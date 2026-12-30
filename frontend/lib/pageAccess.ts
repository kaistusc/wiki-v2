import { cookies } from 'next/headers';
import { cache } from 'react';

import { pool } from './db';
import { fetchWikiUserProfile } from './wikiProfile';
import { activeProtection } from './policies';
import { publicPageId, readPage } from './pageStore';
import { getGlobalPermissions, protectedAccess, type GroupRow } from './pageRules';

export async function getGroups(userId: string | null, includeAll: boolean) {
  const client = await pool.connect();

  try {
    const result = await client.query(
      `
      SELECT
        g.id,
        g.name,
        ug."userId" IS NOT NULL AS member,
        g.permissions,
        g."pageRules" AS page_rules
      FROM groups g
      LEFT JOIN "userGroups" ug
        ON ug."groupId" = g.id
        AND ug."userId" = $1
      WHERE $2 OR ug."userId" IS NOT NULL
      ORDER BY g.name
      `,
      [userId ? Number(userId) : null, includeAll]
    );

    return result.rows as (GroupRow & { member: boolean })[];
  } finally {
    client.release();
  }
}

export const currentUserId = cache(async () => {
  const token = (await cookies()).get('wikijs_token')?.value;
  if (!token) return null;
  const user = await fetchWikiUserProfile(token);
  return user?.id ? String(user.id) : null;
});

const memberGroups = cache(async () => {
  const id = await currentUserId();
  return id ? getGroups(id, false) : [];
});
export async function isAdmin() {
  return (await memberGroups()).some((g) => getGlobalPermissions(g).includes('manage:system'));
}
export async function pageAccess(path: string) {
  const groups = await memberGroups();
  const protection = path && groups.length ? await activeProtection(path) : undefined;
  return protectedAccess(groups, path, protection?.groups);
}

// Wiki.js opens private and trashed pages to members who may move or delete them.
export async function canReadPage(id: number) {
  if (await publicPageId(id)) return true;
  if (!(await memberGroups()).length) return false;
  const page = await readPage(id);
  if (!page) return false;
  const access = await pageAccess(page.path);
  return access.canMove || access.canDelete;
}
