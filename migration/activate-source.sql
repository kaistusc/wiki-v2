-- Only replace untouched conversion drafts in the isolated preview.
BEGIN;
DO $$ BEGIN IF current_database()<>'preview' THEN RAISE EXCEPTION 'Preview required'; END IF; END $$;
LOCK TABLE pages IN SHARE ROW EXCLUSIVE MODE;
CREATE TABLE IF NOT EXISTS mw_draft_backup(id int PRIMARY KEY,content text);
INSERT INTO mw_draft_backup SELECT p.id,p.content FROM pages p JOIN mw_live s USING(id)
 WHERE md5(p.content)=s.baseline AND p."authorId"<>1 AND s.raw<>'' AND
 (p.title LIKE '틀:%' OR p.render LIKE '<div class="kai-import">%')
 ON CONFLICT DO NOTHING;
ALTER TABLE pages DISABLE TRIGGER mw_reformat;
UPDATE pages p SET content=l.raw FROM mw_live l JOIN mw_draft_backup b USING(id)
 WHERE p.id=l.id AND md5(p.content)=l.baseline AND p."authorId"<>1 AND p.content=b.content;
UPDATE mw_live l SET baseline=md5(l.raw) FROM pages p WHERE p.id=l.id AND p.content=l.raw;
ALTER TABLE pages ENABLE TRIGGER mw_reformat;
SELECT count(*) AS editable FROM mw_draft_backup;
COMMIT;
