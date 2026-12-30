#!/usr/bin/env bash
# Runs the real rehearse.sql and Wiki.js schema in a temporary container without network.
set -euo pipefail
cd "$(dirname "$0")"
box=kai-tmp-history
docker run -d --rm --network none --name $box -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16-alpine >/dev/null
tmp=$(mktemp -d)
trap 'docker rm -f $box >/dev/null; rm -rf "$tmp"' EXIT
docker() { command docker "${@/kaiwiki-rehearsal/kai-tmp-history}"; }
export -f docker
q() { docker exec -i $box psql -XqAt -v ON_ERROR_STOP=1 -U postgres "$@"; }
same() { if [[ "$2" != "$3" ]]; then printf 'FAIL %s\ngot  %s\nwant %s\n' "$1" "$2" "$3" >&2; exit 1; fi; }
until docker exec $box pg_isready -h 127.0.0.1 -U postgres >/dev/null; do sleep 0.5; done
q -c 'CREATE DATABASE rehearsal'
docker run -i --rm --network container:$box --entrypoint node ghcr.io/requarks/wiki:2 - >/dev/null <<'JS'
global.WIKI={SERVERPATH:'/wiki/server',config:{db:{type:'postgres'}},logger:console}
const knex=require('/wiki/node_modules/knex')({client:'pg',connection:{host:'127.0.0.1',user:'postgres',database:'rehearsal'}})
knex.migrate.latest({tableName:'migrations',migrationSource:require('/wiki/server/db/migrator-source.js')}).then(()=>knex.destroy()).catch(e=>{console.error(e);process.exit(1)})
JS
q -d rehearsal < ../frontend/prisma/schema.sql 2>/dev/null

# Page 10: three revisions; the latest one (rid 3) has the oldest date and rid 7 comes before rid 5.
# Page 11: hidden second revision. Page 12: escapes, a blank revision, text equal to its Markdown. Page 13: stays Markdown.
# Page 14: a module whose first revision is blank; its body is still fenced.
{
sed -n '/^CREATE TABLE mw_account/,/^CREATE TABLE mw_rev/p' rehearse.py
cat <<'SQL'
CREATE TABLE wiki_file_versions(upload_id uuid,root_id uuid,author_id int,message text);
CREATE TABLE mw_file(id uuid primary key,name text,stored text,size int,mime text,actor int,stamp timestamptz);
INSERT INTO mw_account VALUES(1,'가',NULL,true,NULL),(2,'나',NULL,true,NULL);
INSERT INTO mw_actor VALUES(1,1),(2,2);
INSERT INTO mw_page SELECT i,0,'문서'||i,'p'||i,l,false,'wikitext','h'||i FROM (VALUES(10,3),(11,22),(12,33),(13,41),(298,51)) v(i,l);
INSERT INTO mw_page VALUES(14,828,'모듈:빈','p14',61,false,'Scribunto','h14');
INSERT INTO mw_rev SELECT rid,pid,a,'2020-01-0'||d||'T00:00:00.000Z',false,hidden,length(raw),'요약'||rid,raw,CASE WHEN hidden<>0 THEN '비공개 판본' ELSE coalesce(body,'# '||raw) END FROM (VALUES
 (7,10,1,2,0,'=하나=',NULL),(5,10,2,3,0,'=둘=',NULL),(3,10,1,1,0,'=셋=',NULL),
 (20,11,1,1,0,'첫째',NULL),(21,11,2,2,1,'',NULL),(22,11,1,3,0,'셋째',NULL),
 (30,12,1,1,0,E'\t탭 C:\\new\\N \\\r\n\\.\n끝\\','x'),(31,12,2,2,0,'',''),(32,12,1,3,0,'같은 글자','같은 글자'),(33,12,2,4,0,'마지막',NULL),
 (40,13,1,1,0,'가',NULL),(41,13,2,2,0,'나',NULL),
 (60,14,1,1,0,'','~~~text

~~~'),(61,14,2,2,0,'x','~~~text
x
~~~'),
 (50,298,1,1,0,'옛 회칙',NULL),(51,298,2,2,0,'회칙',NULL)) v(rid,pid,a,d,hidden,raw,body);
SQL
} | q -d rehearsal
sed '/^DO/{N;/<>6115/{N;N;N;d;};}' rehearse.sql | q -d rehearsal >/dev/null

# Same numbering as preview-all.py, and wikitext as the current text as in activate-source.sql.
q -c 'CREATE DATABASE participation TEMPLATE rehearsal' -c 'CREATE ROLE participant_app'
q -d participation <<'SQL'
CREATE TABLE mw_preview_revision(original int primary key,target int unique);
INSERT INTO mw_preview_revision SELECT rid,CASE WHEN "pageId"=298 THEN vid ELSE vid+100000 END FROM mw_version JOIN "pageHistory" ON id=vid;
UPDATE "pageHistory" SET id=id+100000,"pageId"="pageId"+100000 WHERE "pageId"<>298;
UPDATE pages SET id=id+100000 WHERE id<>298;
CREATE TABLE mw_draft_backup(id int PRIMARY KEY,content text);
INSERT INTO mw_draft_backup SELECT id,content FROM pages WHERE id NOT IN (100013,100014);
UPDATE pages SET content=substr(content,3) WHERE id NOT IN (100013,100014);
-- An edit made after the move: Wiki.js saves the current text as a new row.
INSERT INTO "pageHistory"(id,"pageId",path,hash,title,content,"contentType","createdAt","versionDate",action,"authorId","editorKey","localeCode")
 SELECT 200000,id,path,hash,title,content,"contentType",now()::text,"updatedAt",'updated',"authorId","editorKey","localeCode" FROM pages WHERE id=100010;
UPDATE pages SET content='=넷=' WHERE id=100010;
-- A migrated row changed since the move.
UPDATE "pageHistory" SET content='손댐' WHERE id=(SELECT target FROM mw_preview_revision WHERE original=32);
CREATE TABLE start AS SELECT * FROM "pageHistory";
SQL
state() { q -d participation -c 'SELECT md5(string_agg(h::text,chr(10) ORDER BY id)) FROM "pageHistory" h' -c "SELECT to_regclass('mw_history_backup')"; }
load() { bash history-source.sh "$1" "${3:-$tmp/data}" | q -v apply="$2" -d participation; }
# Text shown for each original revision: the next history row, or the page itself.
shown() { q -d participation -c "SELECT string_agg(original||'='||body,' ' ORDER BY id) FROM (
 SELECT h.id,h.\"pageId\",coalesce(m.original,0) AS original,lead(h.content,1,p.content) OVER (PARTITION BY p.id ORDER BY h.id) AS body
 FROM \"pageHistory\" h JOIN pages p ON p.id=h.\"pageId\" LEFT JOIN mw_preview_revision m ON m.target=h.id) v WHERE \"pageId\"=$1"; }

bash history-source.sh export > "$tmp/data"
same 'before' "$(shown 100010)" '7=# =하나= 5=# =둘= 3==셋= 0==넷='
before=$(state)
same 'apply=0' "$(load apply 0 | tail -2)" $'6|0|2|1|0\nNothing was changed. Use apply=1 to save.'
# The README passes a path relative to the caller.
same 'relative path' "$(cd "$tmp" && bash "$OLDPWD/history-source.sh" apply data | q -v apply=0 -d participation | tail -2 | head -1)" '6|0|2|1|0'
same 'apply=0 saves nothing' "$(state)" "$before"

# A file cut anywhere must not be applied.
for size in 1 40 $(($(wc -c < "$tmp/data") - 40)) $(($(wc -c < "$tmp/data") - 5)); do
  head -c "$size" "$tmp/data" > "$tmp/cut"
  if load apply 1 "$tmp/cut" >/dev/null 2>&1; then echo "FAIL cut at $size" >&2; exit 1; fi
done
sed '1d' "$tmp/data" > "$tmp/cut"
if load apply 1 /dev/null >/dev/null 2>&1; then echo 'FAIL empty file' >&2; exit 1; fi
same 'missing line' "$(load apply 1 "$tmp/cut" 2>&1 | grep -o 'Source file is incomplete')" 'Source file is incomplete'
# The stream itself stops before COMMIT.
bash history-source.sh apply "$tmp/data" | sed '/^COMMIT;$/,$d' | q -v apply=1 -d participation >/dev/null 2>&1 || true
same 'cut files save nothing' "$(state)" "$before"

same 'apply=1' "$(load apply 1 | tail -1)" '6|0|2|1|0'
same 'three revisions' "$(shown 100010)" '7==하나= 5==둘= 3==셋= 0==넷='
same 'hidden revision' "$(shown 100011)" '20=첫째 21=비공개 판본 22=셋째'
same 'Markdown page' "$(shown 100013)" '40=# 가 41=# 나'
same 'changed row' "$(q -d participation -c "SELECT content FROM \"pageHistory\" WHERE id=(SELECT target FROM mw_preview_revision WHERE original=32)")" 손댐
same 'kept page number' "$(shown 298)" '50=옛 회칙 51=회칙'
same 'escapes' "$(q -d participation -c 'SELECT h.content=r.raw FROM "pageHistory" h JOIN mw_preview_revision m ON m.target=h.id JOIN mw_rev r ON r.rid=30 WHERE m.original=31')" t
same 'only content changed' "$(q -d participation -c "SELECT count(*) FROM \"pageHistory\" h JOIN start s USING(id) WHERE to_jsonb(h)-'content'<>to_jsonb(s)-'content'")" 0
same 'app may read' "$(q -d participation -c "SELECT has_table_privilege('participant_app','mw_history_backup','SELECT'),has_table_privilege('participant_app','mw_history_backup','UPDATE')")" 't|f'
after=$(state)
same 'second run' "$(load apply 1 | tail -1)" '0|6|2|1|0'
same 'second run saves nothing' "$(state)" "$after"

# Undo leaves a row that someone changed in the meantime.
q -d participation -c "UPDATE \"pageHistory\" SET content='고침' WHERE id=(SELECT target FROM mw_preview_revision WHERE original=51)"
same 'undo' "$(load undo 1 | tail -1)" '5|1'
same 'undo result' "$(q -d participation -c 'SELECT string_agg(m.original::text,$$ $$) FROM "pageHistory" h JOIN start s USING(id) LEFT JOIN mw_preview_revision m ON m.target=h.id WHERE h.content<>s.content')" 51
same 'apply after undo' "$(load apply 1 | tail -1)" '5|1|2|1|0'

# A rehearsal DB whose original text was cleared must stop the export.
q -d rehearsal -c "UPDATE mw_rev SET raw='' WHERE rid=7"
if bash history-source.sh export >/dev/null 2>&1; then echo 'FAIL cleared export' >&2; exit 1; fi
q -d rehearsal -c "UPDATE mw_rev SET raw='=하나=' WHERE rid=7"
bash history-source.sh export >/dev/null

# A shifted rehearsal DB must stop the export.
q -d rehearsal -c "UPDATE \"pageHistory\" SET content='밀림' WHERE id=2"
if bash history-source.sh export >/dev/null 2>&1; then echo 'FAIL shifted export' >&2; exit 1; fi
echo ok
