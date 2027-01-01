import { pool } from './db';
import { importedMode } from './importedPage';
import {
  documentPath,
  legacyTarget,
  legacyWikiPath,
  specialPath,
  type LegacyTarget,
} from './legacyWiki';
import { pageDirectory } from './pageDirectory';

const search = (query: string) => '/search?q=' + encodeURIComponent(query.replaceAll('\0', ''));

// Hidden and missing pages must give the same answer, so only listed pages are used.
export async function legacyLocation(target: LegacyTarget): Promise<string> {
  if (target.kind === 'home') return '/';
  if (target.kind === 'search') return search(target.query);
  const pages = await pageDirectory();
  const mode = 'mode' in target && target.mode ? '?mode=' + target.mode : '';
  if (target.kind === 'title') {
    const path = legacyWikiPath(target.title, pages);
    if (!path) return search(target.title);
    return specialPath(target.title) ? path : path + mode;
  }
  const { rows } = await pool.query<{ page: number; version?: number }>(
    target.kind === 'page'
      ? 'SELECT target AS page FROM mw_preview_page WHERE original=$1'
      : `SELECT h."pageId" AS page,h.id AS version FROM mw_preview_revision r
         JOIN "pageHistory" h ON h.id=r.target WHERE r.original=$1`,
    [target.id]
  );
  const page = pages.find((p) => p.id === rows[0]?.page);
  const path = page && documentPath(page.path);
  if (!path) return '/special';
  return target.kind === 'page' ? path + mode : '/revision/' + page.id + '/' + rows[0].version;
}

export function movedTo(location?: string | null) {
  const headers = { 'Cache-Control': 'private, no-store' };
  if (!location) return new Response(null, { status: 404, headers });
  return new Response(null, { status: 307, headers: { ...headers, Location: location } });
}

export async function legacyResponse(path: string, req: Request) {
  const target = importedMode() ? legacyTarget(path, new URL(req.url).searchParams) : null;
  return movedTo(target && (await legacyLocation(target)));
}
