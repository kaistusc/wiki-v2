import { devMode } from '@/lib/siteMode';
import { pool } from './db';
import { currentUserId, pageAccess } from './pageAccess';
import { fetchAllPages } from './wiki';

export const fileId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
let ready: Promise<void> | undefined;
export function ensureFiles() {
  return (ready ??= pool
    .query(
      `CREATE TABLE IF NOT EXISTS wiki_file_versions(
 upload_id uuid PRIMARY KEY REFERENCES uploads(id),root_id uuid NOT NULL REFERENCES uploads(id),
 author_id integer, message text NOT NULL DEFAULT '')`
    )
    .then(() => {})
    .catch((err) => {
      ready = undefined;
      throw err;
    }));
}
export async function canUpdateFile(id: string) {
  const user = await currentUserId();
  if (!user || !fileId.test(id)) return false;
  await ensureFiles();
  const { rows } = await pool.query(
    'SELECT v.author_id FROM uploads a LEFT JOIN wiki_file_versions v ON v.upload_id=a.id WHERE a.id=$1 AND (v.root_id IS NULL OR v.root_id=a.id)',
    [id]
  );
  return !!rows.length && (String(rows[0].author_id) === user || (await pageAccess('')).canMove);
}
type Item = {
  id: string;
  root: string;
  original_name: string;
  url: string;
  size: number;
  mime_type: string;
  created_at: Date;
  author: string | null;
  message: string | null;
  author_id: number | null;
};
export async function files(id?: string) {
  if (id && !fileId.test(id)) return [];
  await ensureFiles();
  const [pages, user, access, items] = await Promise.all([
    fetchAllPages(),
    currentUserId(),
    pageAccess(''),
    pool.query<Item>(
      `
 SELECT a.*,coalesce(v.root_id,a.id) AS root,v.author_id,u.name AS author,v.message
 FROM uploads a LEFT JOIN wiki_file_versions v ON v.upload_id=a.id LEFT JOIN users u ON u.id=v.author_id
 WHERE ($1::uuid IS NULL OR coalesce(v.root_id,a.id)=$1) ORDER BY a.created_at DESC`,
      [id ?? null]
    ),
  ]);
  const { rows } = await pool.query<{ id: number; content: string }>(
    "SELECT id,content FROM pages WHERE id=ANY($1::int[]) AND content LIKE '%/uploads/%'",
    [pages.map((p) => p.id)]
  );
  const byId = new Map(pages.map((p) => [p.id, p]));
  const original = id ? items.rows.find((item) => item.id === id) : undefined;
  const document = original?.url.startsWith('/uploads/mw/')
    ? pages.find(
        (p) =>
          p.title.normalize() === '파일:' + original.original_name.replaceAll('_', ' ').normalize()
      )
    : undefined;
  const description = document
    ? {
        path: document.path,
        hasContent: !!(
          await pool.query('SELECT 1 FROM pages WHERE id=$1 AND length(trim(content))>0', [
            document.id,
          ])
        ).rowCount,
      }
    : undefined;
  const groups = new Map<string, Item[]>();
  for (const item of items.rows) {
    if (!groups.has(item.root)) groups.set(item.root, []);
    groups.get(item.root)!.push(item);
  }
  return [...groups].flatMap(([root, versions]) => {
    const uses = rows
      .filter((p) => versions.some((v) => p.content.includes(v.url)))
      .map((p) => byId.get(p.id)!);
    if (
      (!devMode || !versions.every((v) => v.url.startsWith('/uploads/'))) &&
      !uses.length &&
      !access.canMove &&
      (!user || !versions.some((v) => String(v.author_id) === user))
    )
      return [];
    return [{ root, versions, uses, description }];
  });
}

// MediaWiki treats underscores and spaces in file titles as equivalent.
export async function importedFileId(title: string) {
  if (!title.startsWith('파일:')) return;
  const name = title.slice(3).replaceAll('_', ' ').trim().normalize();
  const { rows } = await pool.query<{ id: string }>(
    `SELECT id FROM uploads WHERE url LIKE '/uploads/mw/%'
     AND normalize(replace(original_name,'_',' '))=$1 LIMIT 2`,
    [name]
  );
  return rows.length === 1 ? rows[0].id : undefined;
}
