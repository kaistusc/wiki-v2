import { pool } from './db';

// Server only. Turns on content imported from the old MediaWiki, with or without test mode.
export function importedMode() {
  return process.env.WIKI_MEDIAWIKI_COMPAT === '1';
}

// Only called for an already authorized Wiki.js page, after installing migration/live-init.sh.
export async function importedPage(id: number) {
  if (!importedMode()) return;
  const { rows } = await pool.query<{ failed: boolean | null }>(
    `SELECT q.failed FROM mw_draft_backup b
     JOIN mw_live l USING(id) LEFT JOIN mw_pending q USING(id) WHERE b.id=$1`,
    [id]
  );
  return rows[0];
}

export type RevisionFormat = 'markdown' | 'wikitext' | 'converted';
export const convertedMessage = '이 판은 옮겨 오면서 형식이 바뀌어 아직 되돌릴 수 없습니다.';

// A history row stores the text before its edit, so pass the row after each revision, or null for
// the latest one. 'converted' is imported Markdown on a page that is now edited as wikitext.
export async function revisionFormats(
  pageId: number,
  nextHistoryIds: (number | null)[]
): Promise<RevisionFormat[]> {
  if (process.env.WIKI_MEDIAWIKI_COMPAT !== '1') return nextHistoryIds.map(() => 'markdown');
  let wikitext = false;
  try {
    wikitext =
      (await pool.query('SELECT 1 FROM mw_draft_backup WHERE id=$1', [pageId])).rows.length > 0;
    if (!wikitext) return nextHistoryIds.map(() => 'markdown');
    const { rows } = await pool.query<{ id: number }>(
      `SELECT v.target AS id FROM mw_preview_revision v WHERE v.target=ANY($1::int[])
      AND NOT EXISTS (SELECT 1 FROM mw_history_backup b WHERE b.id=v.target)`,
      [nextHistoryIds.filter((id) => id !== null)]
    );
    const converted = new Set(rows.map((r) => r.id));
    return nextHistoryIds.map((id) =>
      id !== null && converted.has(id) ? 'converted' : 'wikitext'
    );
  } catch (error) {
    // Without the migration tables or their grants, revisions stay readable but not restorable.
    if (!['42P01', '42501'].includes((error as { code?: string }).code ?? '')) throw error;
    return nextHistoryIds.map((id) => (wikitext && id === null ? 'wikitext' : 'converted'));
  }
}

export async function revisionFormat(pageId: number, nextHistoryId: number | null) {
  return (await revisionFormats(pageId, [nextHistoryId]))[0];
}
