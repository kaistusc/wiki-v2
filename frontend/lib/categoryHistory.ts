import { pool } from './db';
import { pageCategory } from './organization';
import { currentUserId } from './pageAccess';
import { publicPage } from './pageStore';
import type { WikiPageHistoryItem } from './wiki';

let ready: Promise<void> | undefined;
export function ensureCategoryHistory() {
  return (ready ??= pool
    .query(
      `
    CREATE TABLE IF NOT EXISTS wiki_category_history (
      id bigserial PRIMARY KEY, category_id integer, category_name text NOT NULL,
      source_id integer NOT NULL, author_id integer, message text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS wiki_category_history_lookup
      ON wiki_category_history(category_id, category_name, created_at DESC)
  `
    )
    .then(() => {})
    .catch((error) => {
      ready = undefined;
      throw error;
    }));
}

export async function prepareCategoryHistory(
  sourceId: number,
  events: { name: string; message: string }[]
) {
  if (!events.length) return;
  await ensureCategoryHistory();
  const author = await currentUserId();
  const { rows } = await pool.query<{ id: number; title: string }>(
    `SELECT id,title FROM pages WHERE title LIKE '분류:%' AND path NOT LIKE '\\_\\_trash\\_\\_/%' AND "localeCode"='en'`
  );
  const ids = new Map(rows.map((p) => [pageCategory(p.title), p.id]));
  return async () => {
    await pool.query(
      `INSERT INTO wiki_category_history(category_id, category_name, source_id, author_id, message)
      SELECT category_id, name, $1, $2, message FROM unnest($3::integer[], $4::text[], $5::text[]) AS changes(category_id,name,message)`,
      [
        sourceId,
        author,
        events.map((e) => ids.get(e.name) ?? null),
        events.map((e) => e.name),
        events.map((e) => e.message),
      ]
    );
  };
}

export async function categoryHistory(pageId: number): Promise<WikiPageHistoryItem[]> {
  const page = await pool.query('SELECT title FROM pages WHERE id=$1', [pageId]);
  const name = pageCategory(page.rows[0]?.title ?? '');
  if (!name) return [];
  await ensureCategoryHistory();
  const { rows } = await pool.query(
    `
    SELECT h.id,h.created_at,h.author_id,u.name,h.message FROM wiki_category_history h
    JOIN pages p ON p.id=h.source_id AND ${publicPage}
    LEFT JOIN users u ON u.id=h.author_id
    WHERE h.category_id=$1 OR (h.category_id IS NULL AND h.category_name=$2)
    ORDER BY h.created_at DESC,h.id DESC`,
    [pageId, name]
  );
  return rows.map((row) => ({
    versionId: -Number(row.id),
    versionDate: row.created_at.toISOString(),
    authorId: row.author_id,
    authorName: row.name,
    actionType: 'category',
    valueBefore: null,
    valueAfter: null,
    editMessage: row.message,
  }));
}
