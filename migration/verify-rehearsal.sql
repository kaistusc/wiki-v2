\set ON_ERROR_STOP on
WITH reconstructed AS (
 SELECT h.id, h."pageId" pid,
 lead(h.content,1,p.content) OVER w AS body,
 lead(h."authorId",1,p."authorId") OVER w AS author,
 h."createdAt" stamp
 FROM "pageHistory" h JOIN pages p ON p.id=h."pageId"
 WINDOW w AS (PARTITION BY p.id ORDER BY h.id)
)
SELECT count(*) AS checked,
 count(*) FILTER (WHERE x.body IS DISTINCT FROM r.body OR x.pid IS DISTINCT FROM r.pid) AS content_errors,
 count(*) FILTER (WHERE x.author IS DISTINCT FROM (CASE WHEN (r.hidden&4)<>0 THEN 2000000 ELSE coalesce(a.uid,1000000+a.aid) END)
 OR m.author_id IS DISTINCT FROM x.author) AS author_errors,
 count(*) FILTER (WHERE x.stamp IS DISTINCT FROM r.stamp OR m.edit_message IS DISTINCT FROM r.msg OR m.is_minor IS DISTINCT FROM r.minor) AS meta_errors,
 count(*) FILTER (WHERE ((r.hidden&1)<>0 AND (x.body IS DISTINCT FROM '비공개 판본' OR r.raw<>''))
 OR ((r.hidden&2)<>0 AND m.edit_message IS NOT NULL) OR ((r.hidden&4)<>0 AND x.author<>2000000)) AS restricted_errors
FROM mw_rev r LEFT JOIN mw_actor a ON r.actor=a.aid LEFT JOIN mw_version v USING(rid)
LEFT JOIN reconstructed x ON x.id=v.vid LEFT JOIN wiki_revision_meta m ON m.version_id=v.vid AND m.page_id=r.pid;
SELECT count(*) AS pages,count(distinct path) AS unique_paths,count(*) FILTER(WHERE "isPublished") AS published,
 count(*) FILTER(WHERE content LIKE '%KAIMWTOKEN%' OR content LIKE '%KAIWIKIBREAK%') AS stray_tokens FROM pages;
SELECT count(*) AS accounts,count(*) FILTER(WHERE "isActive") AS active FROM users WHERE NOT "isSystem";
SELECT count(*) AS files FROM uploads JOIN wiki_file_versions ON upload_id=id;
SELECT count(*) AS missing_text FROM mw_rev WHERE (hidden&1)=0 AND bytes>0 AND coalesce(raw,'')='';
