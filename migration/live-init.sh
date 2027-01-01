#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
docker cp country.php kai-format:/tmp/kai/country.php
docker cp tags.php kai-format:/tmp/kai/tags.php
docker cp live.php kai-format:/tmp/kai/live.php
{
cat <<'SQL'
BEGIN;
CREATE TEMP TABLE src(pid int,raw text,baseline text);
COPY src FROM STDIN;
SQL
docker exec kaiwiki-rehearsal psql -XqAt -U postgres -d rehearsal -c "COPY (SELECT p.pid,r.raw,md5(w.content) FROM mw_page p JOIN mw_rev r ON r.rid=p.latest JOIN pages w ON w.id=p.pid WHERE p.model='wikitext' AND (r.hidden&1)=0 AND NOT p.redirect AND p.ns IN(0,4,6,10,12,14,100)) TO STDOUT"
printf '\\.\n'
cat <<'SQL'
CREATE TEMP TABLE refs(pid int,tid int);
COPY refs FROM STDIN;
SQL
docker exec kaiwiki-source-20261222 sh -ec 'export MYSQL_PWD="$MYSQL_ROOT_PASSWORD";exec mariadb -uroot -BN wiki -e "SELECT DISTINCT tl_from,p.page_id FROM templatelinks JOIN linktarget ON lt_id=tl_target_id JOIN page p ON p.page_namespace=lt_namespace AND p.page_title=lt_title"'
printf '\\.\n'
cat <<'SQL'
CREATE TABLE IF NOT EXISTS mw_draft_backup(id int PRIMARY KEY,content text);
CREATE TABLE IF NOT EXISTS mw_live(id int PRIMARY KEY REFERENCES pages ON DELETE CASCADE,raw text NOT NULL,baseline text NOT NULL);
CREATE TABLE IF NOT EXISTS mw_uses(page int REFERENCES mw_live ON DELETE CASCADE,template int REFERENCES mw_live ON DELETE CASCADE, PRIMARY KEY(page,template));
CREATE INDEX IF NOT EXISTS mw_uses_template ON mw_uses(template);
CREATE TABLE IF NOT EXISTS mw_pending(id int PRIMARY KEY REFERENCES mw_live ON DELETE CASCADE,version bigint NOT NULL DEFAULT 1,failed boolean DEFAULT false,queued timestamptz DEFAULT clock_timestamp());
INSERT INTO mw_live SELECT m.target,s.raw,s.baseline FROM src s JOIN mw_preview_page m ON m.original=s.pid JOIN pages p ON p.id=m.target
 WHERE md5(p.content)=s.baseline AND (p.title LIKE '틀:%' OR p.render LIKE '<div class="kai-import">%' OR s.pid IN (224,228,229,236) OR s.pid IN (SELECT tid FROM refs))
 ON CONFLICT DO NOTHING;
INSERT INTO mw_uses SELECT a.id,b.id FROM refs r JOIN mw_preview_page x ON x.original=r.pid JOIN mw_live a ON a.id=x.target
 JOIN mw_preview_page y ON y.original=r.tid JOIN mw_live b ON b.id=y.target ON CONFLICT DO NOTHING;
CREATE OR REPLACE FUNCTION mw_enqueue() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS(SELECT FROM mw_live WHERE id=NEW.id) THEN RETURN NEW; END IF;
 IF NEW.content IS DISTINCT FROM OLD.content OR NEW.title IS DISTINCT FROM OLD.title OR
 (NEW.render IS DISTINCT FROM OLD.render AND coalesce(NEW.render,'') NOT LIKE '<div class="kai-import">%') THEN
   WITH RECURSIVE affected(id) AS (
     SELECT NEW.id UNION SELECT u.page FROM mw_uses u JOIN affected a ON a.id=u.template WHERE NEW.content IS DISTINCT FROM OLD.content OR NEW.title IS DISTINCT FROM OLD.title
   )
   INSERT INTO mw_pending(id) SELECT id FROM affected JOIN mw_draft_backup USING(id) ORDER BY id
   ON CONFLICT (id) DO UPDATE SET version=mw_pending.version+1,failed=false,queued=clock_timestamp();
   PERFORM pg_notify('kai_format','ready');
 END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER mw_reformat AFTER UPDATE OF content,title,render ON pages FOR EACH ROW EXECUTE FUNCTION mw_enqueue();
INSERT INTO mw_pending(id) SELECT id FROM mw_live WHERE id IN (100224,100228,100229,100236) AND NOT EXISTS (SELECT FROM mw_draft_backup b WHERE b.id=mw_live.id) ON CONFLICT DO NOTHING;
SELECT count(*) AS managed FROM mw_live;
SELECT count(*) AS edges FROM mw_uses;
COMMIT;
SQL
} | docker exec -i kai-preview-db psql -Xq -v ON_ERROR_STOP=1 -U postgres -d preview
