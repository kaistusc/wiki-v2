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
