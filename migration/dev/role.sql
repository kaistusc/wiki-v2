\set ON_ERROR_STOP on
\getenv readerpass READER_PASS
BEGIN;
CREATE ROLE kai_reader LOGIN PASSWORD :'readerpass';
ALTER ROLE kai_reader SET default_transaction_read_only=on;
GRANT CONNECT ON DATABASE preview TO kai_reader;
GRANT USAGE ON SCHEMA public TO kai_reader;
GRANT SELECT ON pages,"pageHistory","pageTags",tags,uploads,wiki_file_versions,wiki_revision_meta,wiki_category_history,wiki_protection_log,mw_preview_page,mw_live,mw_pending,mw_draft_backup TO kai_reader;
GRANT SELECT(id,name,"isActive","isSystem") ON users TO kai_reader;
COMMIT;
