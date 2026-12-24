#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
psql_preview() {
  docker exec -i kai-preview-db psql -Xq -v ON_ERROR_STOP=1 -U postgres -d preview
}
{
cat <<'SQL'
BEGIN;
CREATE TEMP TABLE rendered(pid int primary key,html text,toc json);
COPY rendered FROM STDIN;
SQL
docker exec kai-format cat /tmp/kai/output.jsonl | node format-html.cjs
printf '\\.\n'
cat <<'SQL'
CREATE TEMP TABLE baseline(pid int primary key,checksum text);
COPY baseline FROM STDIN;
SQL
docker exec kaiwiki-rehearsal psql -XqAt -U postgres -d rehearsal -c "COPY (SELECT id,md5(content) FROM pages) TO STDOUT"
printf '\\.\n'
cat <<'SQL'
CREATE TABLE IF NOT EXISTS mw_format_backup(id int primary key,previous text,toc json,checksum text);
INSERT INTO mw_format_backup
SELECT p.id,p.render,p.toc,b.checksum FROM rendered r JOIN baseline b USING(pid)
JOIN mw_preview_page m ON m.original=r.pid JOIN pages p ON p.id=m.target
WHERE md5(p.content)=b.checksum AND p.content<>'비공개 판본' AND p."authorId"<>1
ON CONFLICT DO NOTHING;
UPDATE pages p SET render=r.html,toc=r.toc FROM rendered r JOIN mw_preview_page m ON m.original=r.pid
JOIN mw_format_backup b ON m.target=b.id
WHERE p.id=m.target AND md5(p.content)=b.checksum AND p."authorId"<>1;
SELECT count(*) AS imported,count(*) FILTER (WHERE render LIKE '%<table%') AS tables,
count(*) FILTER (WHERE render LIKE '%class="infobox%') AS infoboxes,
count(*) FILTER (WHERE render LIKE '%navbox%') AS navigation FROM pages WHERE render LIKE '<div class="kai-import">%';
COMMIT;
SQL
} | psql_preview
