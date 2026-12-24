import { pool } from './db';
import { referenceIndex } from './references';
import type { PageInfo } from './organization';

export async function pageBodies(pages: PageInfo[]) {
  const { rows } = await pool.query<{ id: number; content: string }>(
    'SELECT id,content FROM pages WHERE id=ANY($1::int[])',
    [pages.map((p) => p.id)]
  );
  return new Map(rows.map((p) => [p.id, p.content]));
}
export async function pagesWithContent(pages: PageInfo[]) {
  const byId = await pageBodies(pages);
  return pages.map((p) => ({ ...p, content: byId.get(p.id) ?? '' }));
}
export async function referenceData(pages: PageInfo[]) {
  return referenceIndex(await pagesWithContent(pages));
}
