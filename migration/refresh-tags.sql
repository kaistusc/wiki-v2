-- Render pages again that show extension tags or missing SVG names as text. Nothing is saved unless apply=1.
\set ON_ERROR_STOP on
BEGIN;
CREATE TEMP TABLE found ON COMMIT DROP AS
SELECT p.id, p.title FROM pages p JOIN mw_live l USING(id)
WHERE render LIKE '<div class="kai-import">%' AND (
  render ~* '&lt;(templatedata|mapframe|maplink|math|imagemap|syntaxhighlight)[\s&/]'
  OR render ~ '>파일:[^<]+\.svg<');
SELECT id, title FROM found ORDER BY id;
SELECT count(*) AS total FROM found;
\if :apply
CREATE TABLE IF NOT EXISTS mw_tag_refresh(id int PRIMARY KEY);
INSERT INTO mw_tag_refresh SELECT id FROM found ON CONFLICT DO NOTHING;
INSERT INTO mw_pending(id) SELECT id FROM found ORDER BY id
ON CONFLICT(id) DO UPDATE SET failed=false,version=mw_pending.version+1;
NOTIFY kai_format, 'ready';
COMMIT;
\else
ROLLBACK;
\echo 'Nothing was changed. Use apply=1 to save.'
\endif
