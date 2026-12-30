import { pool } from './db';
import { visibleBody } from './organization';
import type { WikiPageHistoryItem, WikiPageVersion } from './wiki';

// Readers see these pages without a Wiki.js group. The alias p must be the pages table.
export const publicPage = `NOT p."isPrivate" AND p."isPublished" AND p."localeCode"='en' AND left(p.path,10)<>'__trash__/'`;

export type StoredPage = {
  id: number;
  title: string;
  path: string;
  content: string;
  render: string | null;
  createdAt: string;
  updatedAt: string;
  authorId: number;
  authorName: string;
  tags: { tag: string }[];
};

const validId = (id: number) => Number.isInteger(id) && id > 0 && id <= 2147483647;

export async function publicPageId(id: number) {
  if (!validId(id)) return false;
  const { rows } = await pool.query(`SELECT 1 FROM pages p WHERE p.id=$1 AND ${publicPage}`, [id]);
  return rows.length > 0;
}

// The read functions below also return trashed and private pages. Callers check access first.
export async function readPage(id: number): Promise<StoredPage | undefined> {
  if (!validId(id)) return;
  const { rows } = await pool.query<StoredPage>(
    `SELECT p.id,p.title,p.path,coalesce(p.content,'') AS content,p.render,p."createdAt",p."updatedAt",
    p."authorId",u.name AS "authorName",
    coalesce((SELECT json_agg(json_build_object('tag',t.tag) ORDER BY t.tag)
      FROM "pageTags" pt JOIN tags t ON t.id=pt."tagId" WHERE pt."pageId"=p.id),'[]') AS tags
    FROM pages p LEFT JOIN users u ON u.id=p."authorId" WHERE p.id=$1`,
    [id]
  );
  const page = rows[0];
  if (page) page.content = visibleBody(page.title, page.content);
  return page;
}

type HistoryRow = {
  versionId: number;
  versionDate: string;
  authorId: number | null;
  authorName: string | null;
  displayAuthorId: number | null;
  displayAuthorName: string | null;
  first: boolean;
  before: string;
  after: string;
  editMessage: string | null;
  isMinor: boolean | null;
  byteSize: number | null;
  byteDiff: number | null;
  editDate: string | Date;
};

export function historyItem(row: HistoryRow): WikiPageHistoryItem {
  const moved = row.before !== row.after;
  return {
    versionId: row.versionId,
    versionDate: row.versionDate,
    authorId: row.authorId,
    authorName: row.authorName,
    actionType: moved ? 'move' : row.first ? 'initial' : 'edit',
    valueBefore: moved ? row.before : null,
    valueAfter: moved ? row.after : null,
    editMessage: row.editMessage,
    isMinor: row.isMinor ?? false,
    byteSize: row.byteSize,
    byteDiff: row.byteDiff,
    displayDate: new Date(row.editDate).toISOString(),
    displayAuthorId: row.displayAuthorId,
    displayAuthorName: row.displayAuthorName ?? 'Unknown',
  };
}

// A row stores the state before its edit, so the editor and new path come from the next row.
export async function readHistory(
  pageId: number,
  limit: number | null = null,
  offset = 0
): Promise<WikiPageHistoryItem[]> {
  if (!validId(pageId)) return [];
  const { rows } = await pool.query<HistoryRow>(
    `SELECT e.*,a.name AS "authorName",d.name AS "displayAuthorName",m.edit_message AS "editMessage",
    m.is_minor AS "isMinor",m.byte_size AS "byteSize",m.byte_diff AS "byteDiff",
    coalesce(m.created_at,e.edited::timestamptz) AS "editDate"
    FROM (
      SELECT h.id AS "versionId",h."versionDate",h."authorId",h."createdAt" AS edited,h.path AS before,
      lead(h.path,1,p.path) OVER w AS after,lead(h."authorId",1,p."authorId") OVER w AS "displayAuthorId",
      row_number() OVER w=1 AS first
      FROM "pageHistory" h JOIN pages p ON p.id=h."pageId" WHERE p.id=$1
      WINDOW w AS (ORDER BY h.id)
    ) e
    LEFT JOIN users a ON a.id=e."authorId" LEFT JOIN users d ON d.id=e."displayAuthorId"
    LEFT JOIN wiki_revision_meta m ON m.page_id=$1 AND m.version_id=e."versionId"
    ORDER BY e."versionId" DESC LIMIT $2 OFFSET $3`,
    [pageId, limit, offset]
  );
  return rows.map(historyItem);
}

// Like Wiki.js, returns the state before edit versionId. That edit's result is in nextHistoryId.
export async function readVersion(
  pageId: number,
  versionId: number
): Promise<WikiPageVersion | null> {
  if (!validId(pageId) || !validId(versionId)) return null;
  const { rows } = await pool.query<WikiPageVersion>(
    `SELECT h.id AS "versionId",h."pageId",h.title,coalesce(h.description,'') AS description,h.path,
    h."localeCode" AS locale,coalesce(h.content,'') AS content,h."contentType",h."editorKey" AS editor,
    '[]'::json AS tags,h."isPrivate",h."isPublished",h."authorId"::text AS "authorId",u.name AS "authorName",
    h.action,h."createdAt",h."versionDate",
    (SELECT min(n.id) FROM "pageHistory" n WHERE n."pageId"=h."pageId" AND n.id>h.id) AS "nextHistoryId"
    FROM "pageHistory" h LEFT JOIN users u ON u.id=h."authorId" WHERE h."pageId"=$1 AND h.id=$2`,
    [pageId, versionId]
  );
  const version = rows[0];
  if (version) version.content = visibleBody(version.title, version.content);
  return version ?? null;
}
