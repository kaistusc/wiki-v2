\set ON_ERROR_STOP on
\getenv app_pass APP_PASS
BEGIN;
DO $$ BEGIN IF current_database()<>'participation' OR (SELECT count(*) FROM mw_preview_page)<>6115 THEN RAISE EXCEPTION 'Test clone required'; END IF; END $$;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE ROLE participant_app LOGIN PASSWORD :'app_pass';
-- The preview clone may already have it from history-source.sql.
CREATE TABLE IF NOT EXISTS mw_history_backup(id int PRIMARY KEY, content text NOT NULL);
CREATE TABLE test_accounts(id int PRIMARY KEY REFERENCES users, handle text UNIQUE NOT NULL);
CREATE TABLE test_blobs(id uuid PRIMARY KEY REFERENCES uploads, data bytea NOT NULL CHECK(octet_length(data) BETWEEN 1 AND 10485760));
INSERT INTO groups(name,permissions,"pageRules","createdAt","updatedAt")
VALUES ('테스트 참여자','["read:pages","read:source","read:history","write:pages","manage:pages","delete:pages","read:assets","write:assets","read:comments","write:comments"]',
'[{"id":"test","match":"START","path":"","roles":["read:pages","read:source","read:history","write:pages","manage:pages","delete:pages","read:assets","write:assets","read:comments","write:comments"],"locales":["en"],"deny":false}]',now(),now());
UPDATE users SET "isActive"=false,password=NULL WHERE id=1;
UPDATE pages SET "isPublished"=true WHERE id IN (SELECT target FROM mw_preview_page) AND NOT "isPrivate";
GRANT CONNECT ON DATABASE participation TO participant_app;
GRANT USAGE,CREATE ON SCHEMA public TO participant_app;
GRANT SELECT ON pages,"pageHistory","pageTags",tags,uploads,"userGroups",groups, mw_preview_page,mw_preview_revision,mw_live,mw_pending,mw_draft_backup,test_accounts,test_blobs TO participant_app;
GRANT SELECT(id,name,"isActive","isSystem","createdAt","updatedAt") ON users TO participant_app;
GRANT INSERT ON uploads,test_blobs TO participant_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO participant_app;
GRANT SELECT ON mw_preview_revision, mw_history_backup TO participant_app;
DO $$ DECLARE t text; BEGIN
FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename LIKE 'wiki\_%' LOOP
 EXECUTE format('ALTER TABLE %I OWNER TO participant_app',t);
END LOOP;
END $$;
CREATE FUNCTION register_participant(handle_in text,pass_in text) RETURNS int SECURITY DEFINER SET search_path=pg_catalog,public LANGUAGE plpgsql AS $$
DECLARE uid int;
BEGIN
 IF handle_in !~ '^[a-z0-9_]{3,24}$' OR length(pass_in)<10 OR octet_length(pass_in)>72 THEN RAISE EXCEPTION 'invalid account'; END IF;
 INSERT INTO users(email,name,password,"isActive","isVerified","createdAt","updatedAt",timezone)
 VALUES(handle_in||'@participant.invalid',handle_in,public.crypt(pass_in,public.gen_salt('bf',12)),true,true,now(),now(),'Asia/Seoul') RETURNING id INTO uid;
 INSERT INTO test_accounts VALUES(uid,handle_in);
 INSERT INTO "userGroups"("userId","groupId") SELECT uid,id FROM groups WHERE name='테스트 참여자';
 RETURN uid;
END $$;
REVOKE ALL ON FUNCTION register_participant(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION register_participant(text,text) TO participant_app;
COMMIT;
