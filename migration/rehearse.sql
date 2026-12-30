\set ON_ERROR_STOP on
BEGIN;
DO $$ BEGIN
 IF current_database()<>'rehearsal' OR EXISTS(SELECT FROM users) OR EXISTS(SELECT FROM pages)
 THEN RAISE EXCEPTION 'Empty rehearsal database required'; END IF;
END $$;
INSERT INTO locales(code,name,"nativeName","isRTL","createdAt","updatedAt") VALUES('en','English','English',false,now(),now());
INSERT INTO editors(key,"isEnabled",config) VALUES('markdown',true,'{}');
INSERT INTO authentication(key,"strategyKey","displayName","autoEnrollGroups","domainWhitelist",config,"isEnabled")
 VALUES('local','local','Local','[]','[]','{}',false);
CREATE TABLE mw_identity AS
 SELECT uid AS id,name,registration FROM mw_account
 UNION ALL SELECT 1000000+aid,'익명 기여자 '||aid,NULL FROM mw_actor WHERE uid IS NULL
 UNION ALL SELECT 2000000,'숨김 처리',NULL;
INSERT INTO users(id,name,email,"providerKey","isActive","isSystem","isVerified","createdAt","updatedAt","localeCode","defaultEditor")
 SELECT id,name,'mw-'||id||'@example.invalid','local',false,id>=1000000,false,
 coalesce(registration,'2026-12-22T00:44:51.000Z'),coalesce(registration,'2026-12-22T00:44:51.000Z'),'en','markdown' FROM mw_identity;
CREATE TEMP TABLE edits AS
 SELECT r.*,CASE WHEN (hidden&4)<>0 THEN 2000000 ELSE coalesce(uid,1000000+aid) END AS author
 FROM mw_rev r JOIN mw_actor ON aid=actor;
CREATE TEMP TABLE ordered AS
 SELECT e.*,row_number() over w as num,first_value(author) over w as creator,first_value(stamp) over w as firstdate,
 lag(body) over w as previous,lag(author) over w as prev_author,lag(stamp) over w as prev_date,lag(bytes) over w as prev_bytes
 FROM edits e JOIN mw_page p USING(pid)
 WINDOW w AS (PARTITION BY pid ORDER BY rid=latest,stamp,rid);
INSERT INTO pages(id,path,title,hash,description,content,"contentType","editorKey","localeCode","isPublished","isPrivate","authorId","creatorId","createdAt","updatedAt",extra,toc)
 SELECT pid,path,left(title,255),hash,'',body,'markdown','markdown','en',false,false,author,creator,firstdate,stamp,'{}','[]'
 FROM ordered JOIN mw_page USING(pid) WHERE rid=latest;
-- Each Wiki.js history row stores the version BEFORE this edit.
CREATE TABLE mw_version AS SELECT rid,row_number() over(order by pid,num)::int AS vid FROM ordered;
INSERT INTO "pageHistory"(id,"pageId",path,title,hash,description,content,"contentType","editorKey","localeCode","isPublished","isPrivate","authorId","createdAt","versionDate",action)
 SELECT vid,pid,path,left(title,255),hash,'',coalesce(previous,''),'markdown','markdown','en',false,false,coalesce(prev_author,author),stamp,coalesce(prev_date,stamp),
 CASE WHEN num=1 THEN 'initial' ELSE 'updated' END
 FROM ordered JOIN mw_page USING(pid) JOIN mw_version USING(rid);
INSERT INTO wiki_revision_meta(page_id,version_id,author_id,author_name,edit_message,is_minor,created_at,updated_at,byte_size,byte_diff)
 SELECT pid,vid,author,name,msg,minor,stamp::timestamptz,stamp::timestamptz,bytes,bytes-coalesce(prev_bytes,0)
 FROM ordered JOIN mw_version USING(rid) JOIN users ON id=author;
INSERT INTO uploads(id,original_name,stored_name,mime_type,size,path,url,created_at)
 SELECT id,name,stored,mime,size,'uploads/mw/'||stored,'/uploads/mw/'||stored,stamp FROM mw_file;
INSERT INTO wiki_file_versions(upload_id,root_id,author_id,message)
 SELECT id,id,coalesce(uid,1000000+aid),'' FROM mw_file JOIN mw_actor ON actor=aid;
SELECT setval(pg_get_serial_sequence('users','id'),max(id)) FROM users;
SELECT setval(pg_get_serial_sequence('pages','id'),max(id)) FROM pages;
SELECT setval(pg_get_serial_sequence('"pageHistory"','id'),max(id)) FROM "pageHistory";
DO $$ BEGIN
 IF (SELECT count(*) FROM pages)<>6115 OR (SELECT count(*) FROM "pageHistory")<>17082
 OR (SELECT count(*) FROM wiki_file_versions)<>980 OR (SELECT count(*) FROM users WHERE NOT "isSystem")<>55
 THEN RAISE EXCEPTION 'Unexpected rehearsal counts'; END IF;
END $$;
COMMIT;
BEGIN;
UPDATE pages SET "publishStartDate"=coalesce("publishStartDate",''),"publishEndDate"=coalesce("publishEndDate",'')
 WHERE "publishStartDate" IS NULL OR "publishEndDate" IS NULL;
UPDATE "pageHistory" SET "publishStartDate"=coalesce("publishStartDate",''),"publishEndDate"=coalesce("publishEndDate",'')
 WHERE "publishStartDate" IS NULL OR "publishEndDate" IS NULL;
COMMIT;
