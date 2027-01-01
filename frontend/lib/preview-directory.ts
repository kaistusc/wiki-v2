// Only published pages that every reader may open.
import { cache } from 'react';
import { pool } from './db';
import { publicPage } from './pageStore';

import type { PageInfo } from './organization';

export const previewDirectory = cache(async () => {
  const { rows } = await pool.query<PageInfo & { updatedAt: string }>(`
    SELECT p.id,p.path,p.title,p."updatedAt",coalesce(t.tags,ARRAY[]::varchar[]) AS tags
    FROM pages p LEFT JOIN (
        SELECT pt."pageId",array_agg(t.tag ORDER BY t.tag) AS tags
        FROM "pageTags" pt JOIN tags t ON t.id=pt."tagId" GROUP BY pt."pageId"
    ) t ON p.id=t."pageId"
    WHERE ${publicPage} ORDER BY p.path`);
  return rows;
});
