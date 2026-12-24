\set ON_ERROR_STOP on
\getenv editorpass EDITOR_PASS
BEGIN ISOLATION LEVEL REPEATABLE READ;
DO $$ BEGIN
 IF current_database()<>'preview' OR (SELECT count(*) FROM public.mw_preview_page)<>6115
 THEN RAISE EXCEPTION 'Expected preview snapshot'; END IF;
END $$;
CREATE ROLE kai_tester LOGIN PASSWORD :'editorpass';
CREATE SCHEMA sandbox;
ALTER ROLE kai_tester IN DATABASE preview SET search_path=sandbox,pg_catalog;
ALTER ROLE kai_tester SET statement_timeout='25s';
SET LOCAL search_path=sandbox,pg_catalog;
CREATE TABLE pages AS SELECT p.* FROM public.pages p JOIN public.mw_preview_page m ON m.target=p.id WHERE NOT p."isPrivate";
ALTER TABLE pages ADD PRIMARY KEY (id), ADD UNIQUE(path), ADD COLUMN revision int NOT NULL DEFAULT 0;
CREATE SEQUENCE new_id START 10000000;
CREATE TABLE mw_preview_page AS TABLE public.mw_preview_page;
ALTER TABLE mw_preview_page ADD PRIMARY KEY(target);
CREATE TABLE uploads AS TABLE public.uploads;
ALTER TABLE uploads ADD PRIMARY KEY(id), ADD UNIQUE(stored_name);
CREATE TABLE blobs(id uuid PRIMARY KEY REFERENCES uploads, data bytea NOT NULL CHECK(octet_length(data) BETWEEN 1 AND 10485760));
CREATE TABLE events(id serial PRIMARY KEY, page int NOT NULL REFERENCES pages, kind text NOT NULL, body text, stamp timestamptz DEFAULT now());
CREATE TABLE bin(id integer PRIMARY KEY REFERENCES pages, path text UNIQUE NOT NULL);
CREATE TABLE mw_uses AS TABLE public.mw_uses;
ALTER TABLE mw_uses ADD PRIMARY KEY(page,template);
CREATE INDEX ON mw_uses(template);
CREATE TABLE mw_pending (LIKE public.mw_pending INCLUDING ALL);
CREATE VIEW users AS SELECT id,name,"isActive","isSystem" FROM public.users;
DO $$ DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['pageHistory','pageTags','tags','wiki_file_versions','wiki_revision_meta','wiki_category_history','wiki_protection_log','mw_live','mw_draft_backup'] LOOP
 EXECUTE format('CREATE VIEW %I AS SELECT * FROM public.%I',t,t);
 END LOOP;
END $$;
GRANT CONNECT ON DATABASE preview TO kai_tester;
GRANT USAGE ON SCHEMA sandbox TO kai_tester;
GRANT SELECT ON ALL TABLES IN SCHEMA sandbox TO kai_tester;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA sandbox TO kai_tester;
GRANT INSERT ON uploads,blobs,events,mw_preview_page,mw_uses TO kai_tester;
GRANT INSERT,UPDATE ON pages TO kai_tester;
GRANT INSERT,DELETE ON bin TO kai_tester;
GRANT INSERT,UPDATE,DELETE ON mw_pending TO kai_tester;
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
   PERFORM pg_notify('kai_sandbox','ready');
 END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER mw_reformat AFTER UPDATE OF content,title,render ON pages FOR EACH ROW EXECUTE FUNCTION mw_enqueue();
COMMIT;
