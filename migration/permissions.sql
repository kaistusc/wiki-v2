-- Carry over edit protection and namespace rules. Nothing is saved unless apply=1.
-- Variables: apply, member_group, admin_id, list (contents of protection.tsv)
\set ON_ERROR_STOP on
BEGIN;
CREATE TEMP TABLE setting ON COMMIT DROP AS SELECT :'member_group'::text AS member, :'admin_id'::int AS admin;
CREATE TEMP TABLE source ON COMMIT DROP AS
SELECT split_part(line,E'\t',1) AS original, split_part(line,E'\t',2) AS kind
FROM string_to_table(:'list',E'\n') AS line WHERE line<>'';
DO $$
DECLARE missing text; allowing text;
BEGIN
 IF to_regclass('wiki_protection_log') IS NULL OR to_regclass('mw_preview_page') IS NULL THEN
   RAISE EXCEPTION 'wiki_protection_log and mw_preview_page are required';
 END IF;
 IF NOT EXISTS(SELECT FROM source) OR EXISTS(SELECT FROM source WHERE original !~ '^[0-9]+$' OR kind NOT IN ('direct','cascade'))
   OR (SELECT count(*)<>count(DISTINCT original) FROM source) THEN
   RAISE EXCEPTION 'Invalid protection list';
 END IF;
 IF (SELECT count(*) FROM groups JOIN setting ON name=member)<>1 OR (SELECT count(*) FROM groups WHERE name='Officer')>1 THEN
   RAISE EXCEPTION 'Group name must match exactly one group';
 END IF;
 IF EXISTS(SELECT FROM groups, setting WHERE (name=member OR name='Officer')
   AND (member='Officer' OR "isSystem" OR permissions::jsonb ? 'manage:system')) THEN
   RAISE EXCEPTION 'System and administrator groups cannot be changed';
 END IF;
 IF NOT EXISTS(SELECT FROM "userGroups" u JOIN groups g ON g.id=u."groupId" JOIN setting ON admin=u."userId"
   WHERE g.permissions::jsonb ? 'manage:system') THEN
   RAISE EXCEPTION 'admin_id must be an administrator';
 END IF;
 -- A longer path beats the new deny rules. END, REGEX and TAG rules need a manual check in the output.
 SELECT string_agg(rule::text,', ') INTO allowing FROM groups JOIN setting ON name=member, jsonb_array_elements("pageRules"::jsonb) AS rule
 WHERE coalesce(rule->>'id','') NOT LIKE 'kai-%' AND NOT coalesce((rule->>'deny')::boolean,false) AND (NOT rule ? 'roles' OR rule->'roles' ? 'write:pages')
   AND EXISTS(SELECT FROM unnest(ARRAY['학부총학생회:','프로젝트:','미디어위키:','모듈:']) AS prefix
     WHERE starts_with(rule->>'path',prefix) AND (rule->>'path'<>prefix OR upper(rule->>'match')='EXACT'));
 IF allowing IS NOT NULL THEN RAISE EXCEPTION 'Rules would override the new restrictions: %', allowing; END IF;
 SELECT string_agg(original,', ') INTO missing FROM source s
 WHERE NOT EXISTS(SELECT FROM mw_preview_page m JOIN pages p ON p.id=m.target WHERE m.original=s.original::int);
 IF missing IS NOT NULL THEN RAISE EXCEPTION 'No imported page for: %', missing; END IF;
END $$;
LOCK TABLE groups, wiki_protection_log IN SHARE ROW EXCLUSIVE MODE;

CREATE TABLE IF NOT EXISTS mw_group_backup(id int PRIMARY KEY, permissions json NOT NULL, "pageRules" json NOT NULL);
INSERT INTO groups(name,permissions,"pageRules","createdAt","updatedAt")
SELECT 'Officer','[]','[]',now(),now() WHERE NOT EXISTS(SELECT FROM groups WHERE name='Officer');
INSERT INTO mw_group_backup SELECT id,permissions,"pageRules" FROM groups, setting WHERE name IN (member,'Officer') ON CONFLICT DO NOTHING;

-- Keep other rules, but only administrators delete, and only officers move (frontend/tests/pageRules.test.ts).
-- The officer pattern is longer than the denied prefix, so it wins for officers who are also members.
WITH wanted AS (
 SELECT member AS name, '["read:pages","write:pages"]'::jsonb AS permissions, '[
  {"id":"kai-member","match":"START","path":"","roles":["read:pages","write:pages"],"locales":["en"],"deny":false},
  {"id":"kai-official","match":"START","path":"학부총학생회:","roles":["write:pages"],"locales":["en"],"deny":true},
  {"id":"kai-project","match":"START","path":"프로젝트:","roles":["write:pages"],"locales":["en"],"deny":true},
  {"id":"kai-interface","match":"START","path":"미디어위키:","roles":["write:pages"],"locales":["en"],"deny":true},
  {"id":"kai-module","match":"START","path":"모듈:","roles":["write:pages"],"locales":["en"],"deny":true}]'::jsonb AS rules FROM setting
 UNION ALL SELECT 'Officer', '["write:pages","manage:pages"]', '[
  {"id":"kai-officer","match":"REGEX","path":"^학부총학생회:","roles":["write:pages","manage:pages"],"locales":["en"],"deny":false}]'
)
UPDATE groups g SET "updatedAt"=now(),
 permissions=(g.permissions::jsonb - ARRAY['manage:pages','delete:pages'] - ARRAY(SELECT jsonb_array_elements_text(w.permissions)) || w.permissions)::json,
 "pageRules"=(coalesce((
   SELECT jsonb_agg(CASE WHEN (rule->>'deny')::boolean OR NOT rule ? 'roles' THEN rule
     ELSE jsonb_set(rule,'{roles}',(rule->'roles') - ARRAY['manage:pages','delete:pages']) END ORDER BY n)
   FROM jsonb_array_elements(g."pageRules"::jsonb) WITH ORDINALITY AS r(rule,n) WHERE coalesce(rule->>'id','') NOT LIKE 'kai-%'
 ),'[]') || w.rules)::json
FROM wanted w WHERE g.name=w.name;
SELECT g.name, b.permissions AS old_permissions, g.permissions, b."pageRules" AS old_rules, g."pageRules" AS rules
FROM groups g JOIN mw_group_backup b USING(id) ORDER BY g.id \gx

-- Any earlier record means an administrator already decided for that page. No allowed group means administrators only.
CREATE TEMP TABLE added ON COMMIT DROP AS
SELECT p.id, s.kind, p.title FROM source s JOIN mw_preview_page m ON m.original=s.original::int JOIN pages p ON p.id=m.target
WHERE NOT EXISTS(SELECT FROM wiki_protection_log l WHERE l.page_id=p.id);
INSERT INTO wiki_protection_log(page_id,author_id,enabled,reason,expires)
SELECT id,admin,true,'기존 위키에서 이전한 보호',NULL FROM added, setting ORDER BY id;
SELECT * FROM added ORDER BY id;
SELECT kind, count(*) AS added FROM added GROUP BY ROLLUP(kind) ORDER BY kind;
\if :apply
COMMIT;
\else
ROLLBACK;
\echo 'Nothing was changed. Use apply=1 to save.'
\endif
