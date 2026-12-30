-- Put the original wikitext back into migrated history rows. Nothing is saved unless apply=1.
-- Run through history-source.sh, which opens the transaction and loads source(rid,raw,before).
DO $$ BEGIN
 IF current_database() NOT IN ('preview','participation') THEN RAISE EXCEPTION 'Unexpected database'; END IF;
 IF NOT EXISTS(SELECT FROM source WHERE rid=0 AND (raw,before)=(
   SELECT count(*)::text,md5(string_agg(rid||md5(raw)||before,'' ORDER BY rid)) FROM source WHERE rid<>0)) THEN
   RAISE EXCEPTION 'Source file is incomplete';
 END IF;
END $$;
CREATE TABLE IF NOT EXISTS mw_history_backup(id int PRIMARY KEY,content text NOT NULL);
DO $$ BEGIN
 IF EXISTS(SELECT FROM pg_roles WHERE rolname='participant_app') THEN GRANT SELECT ON mw_history_backup TO participant_app; END IF;
END $$;
\if :undo
-- Only rows that still hold the text we put in.
CREATE TEMP TABLE target ON COMMIT DROP AS
SELECT h.id,h."pageId" AS page FROM source s JOIN mw_preview_revision m ON m.original=s.rid JOIN "pageHistory" h ON h.id=m.target
JOIN mw_history_backup b ON b.id=h.id WHERE h.content=s.raw FOR UPDATE OF h;
SELECT (SELECT count(*) FROM target) AS restored,(SELECT count(*) FROM mw_history_backup WHERE id NOT IN (SELECT id FROM target)) AS kept;
\if :apply
UPDATE "pageHistory" h SET content=b.content FROM target t JOIN mw_history_backup b USING(id) WHERE h.id=t.id;
DELETE FROM mw_history_backup b USING target t WHERE b.id=t.id;
\endif
\else
-- Rows whose text stays the same are recorded too: a backup row means the revision is wikitext.
CREATE TEMP TABLE target ON COMMIT DROP AS
SELECT h.id,h."pageId" AS page,s.raw FROM source s JOIN mw_preview_revision m ON m.original=s.rid JOIN "pageHistory" h ON h.id=m.target
JOIN mw_draft_backup d ON d.id=h."pageId"
WHERE md5(h.content)=s.before AND NOT EXISTS(SELECT FROM mw_history_backup b WHERE b.id=h.id) FOR UPDATE OF h;
SELECT p.id,p.title,count(*) AS revisions FROM target t JOIN pages p ON p.id=t.page GROUP BY p.id ORDER BY p.id;
SELECT (SELECT count(*) FROM target) AS changed,
 count(*) FILTER (WHERE b.id IS NOT NULL) AS already_done,
 count(*) FILTER (WHERE h.id IS NOT NULL AND d.id IS NULL) AS markdown_pages,
 count(*) FILTER (WHERE d.id IS NOT NULL AND b.id IS NULL AND md5(h.content) IS DISTINCT FROM s.before) AS different_text,
 count(*) FILTER (WHERE h.id IS NULL) AS missing
FROM source s LEFT JOIN mw_preview_revision m ON m.original=s.rid LEFT JOIN "pageHistory" h ON h.id=m.target
LEFT JOIN mw_draft_backup d ON d.id=h."pageId" LEFT JOIN mw_history_backup b ON b.id=h.id WHERE s.rid<>0;
\if :apply
INSERT INTO mw_history_backup SELECT h.id,h.content FROM "pageHistory" h JOIN target USING(id);
UPDATE "pageHistory" h SET content=t.raw FROM target t WHERE h.id=t.id;
\endif
\endif
\if :apply
COMMIT;
\else
ROLLBACK;
\echo 'Nothing was changed. Use apply=1 to save.'
\endif
