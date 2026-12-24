import { pool } from './db';
let ready: Promise<void> | undefined;
export function ensurePolicies() {
  return (ready ??= pool
    .query(
      `
 CREATE TABLE IF NOT EXISTS wiki_protection_log(
 id bigserial PRIMARY KEY,page_id integer NOT NULL,author_id integer NOT NULL,
 enabled boolean NOT NULL,reason text NOT NULL,expires timestamptz,
 created_at timestamptz NOT NULL DEFAULT now());
 CREATE TABLE IF NOT EXISTS wiki_protection_groups(
 action_id bigint NOT NULL REFERENCES wiki_protection_log(id), group_id integer NOT NULL,
 PRIMARY KEY(action_id,group_id));
 CREATE INDEX IF NOT EXISTS wiki_protection_page ON wiki_protection_log(page_id,id DESC)
 `
    )
    .then(() => {})
    .catch((error) => {
      ready = undefined;
      throw error;
    }));
}
export async function activeProtection(path: string) {
  await ensurePolicies();
  const { rows } = await pool.query<{ reason: string; expires: Date | null; groups: number[] }>(
    `
 SELECT reason,expires,ARRAY(SELECT group_id FROM wiki_protection_groups WHERE action_id=last_action.id) AS groups FROM (
 SELECT l.* FROM wiki_protection_log l JOIN pages p ON p.id=l.page_id
 WHERE p.path=$1 AND p."localeCode"='en' ORDER BY l.id DESC LIMIT 1
 ) last_action WHERE enabled AND (expires IS NULL OR expires>now())`,
    [path]
  );
  return rows[0];
}
