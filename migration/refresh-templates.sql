BEGIN;
INSERT INTO mw_pending(id)
SELECT p.id FROM pages p JOIN mw_live l USING(id)
WHERE p.title LIKE '틀:%' AND (coalesce(p.render,'') NOT LIKE '<div class="kai-import">%'
  OR (p.title LIKE '틀:나라자료 %' AND p.render LIKE '%나라자료/설명문서%')
  OR p.render LIKE '%&lt;onlyinclude&gt;%')
AND p.content<>'' AND p."authorId"<>1
ORDER BY (p.title='틀:나라자료 바레인') DESC,p.id
ON CONFLICT(id) DO UPDATE SET failed=false,version=mw_pending.version+1;
NOTIFY kai_format, 'ready';
COMMIT;
