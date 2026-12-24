-- Aggregate checks for a restored MediaWiki 1.43 wiki database.
SELECT (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()) AS tables_count,
 (SELECT COUNT(*) FROM user) AS accounts,
 (SELECT COUNT(*) FROM actor WHERE actor_user IS NULL) AS unlinked_actors,
 (SELECT COUNT(*) FROM page) AS pages,
 (SELECT SUM(page_is_redirect) FROM page) AS redirects,
 (SELECT COUNT(*) FROM revision) AS revisions,
 (SELECT COUNT(*) FROM revision WHERE rev_deleted<>0) AS restricted_revisions,
 (SELECT COUNT(*) FROM archive) AS archived_revisions,
 (SELECT COUNT(*) FROM image) AS files,
 (SELECT COUNT(*) FROM oldimage) AS old_files,
 (SELECT COUNT(*) FROM filearchive) AS deleted_files;
SELECT COUNT(*) AS missing_latest FROM page p LEFT JOIN revision r
 ON r.rev_id=p.page_latest AND r.rev_page=p.page_id WHERE r.rev_id IS NULL;
SELECT SUM(p.page_id IS NULL) AS missing_pages, SUM(a.actor_id IS NULL) AS missing_actors,
 SUM(a.actor_user IS NOT NULL AND u.user_id IS NULL) AS missing_users
 FROM revision r LEFT JOIN page p ON p.page_id=r.rev_page
 LEFT JOIN actor a ON a.actor_id=r.rev_actor LEFT JOIN user u ON u.user_id=a.actor_user;
SELECT page_namespace, page_content_model, COUNT(*) AS pages, SUM(page_is_redirect) AS redirects
 FROM page GROUP BY 1,2 ORDER BY 1,2;
SELECT COUNT(*) AS missing_main_content FROM revision r
 LEFT JOIN slots s ON s.slot_revision_id=r.rev_id AND s.slot_role_id=(SELECT role_id FROM slot_roles WHERE role_name='main')
 LEFT JOIN content c ON c.content_id=s.slot_content_id WHERE c.content_id IS NULL;
