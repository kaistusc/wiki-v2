// Only published pages from the isolated test database.
import { cache } from 'react';
import { pool } from './db';

import type { PageInfo } from './organization';

export const previewDirectory = cache(async () => {
  const { rows } = await pool.query<PageInfo & { updatedAt: string }>(`
    SELECT p.id,p.path,p.title,p."updatedAt",coalesce(t.tags,ARRAY[]::varchar[]) AS tags
    FROM pages p LEFT JOIN (
        SELECT pt."pageId",array_agg(t.tag ORDER BY t.tag) AS tags
        FROM "pageTags" pt JOIN tags t ON t.id=pt."tagId" GROUP BY pt."pageId"
    ) t ON p.id=t."pageId"
    WHERE NOT p."isPrivate" AND p."isPublished" AND p."localeCode"='en' AND left(p.path,10)<>'__trash__/' ORDER BY p.path`);
  return rows;
});
