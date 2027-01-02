import { pool } from '@/lib/db';
import { importedFileId } from '@/lib/files';
import { importedMode } from '@/lib/importedPage';
import { movedTo } from '@/lib/legacyRedirect';
import { legacyArchiveName, legacyFileName } from '@/lib/legacyWiki';

export async function GET(_: Request, { params }: { params: Promise<{ path: string[] }> }) {
  if (!importedMode()) return movedTo();
  const { path } = await params;
  const archive = legacyArchiveName(path);
  if (archive) {
    // Same deterministic archive ID as migration/old_files.py. Never fall back to the current file.
    const { rows } = await pool.query<{ url: string }>(
      `SELECT u.url FROM uploads u JOIN wiki_file_versions v ON v.upload_id=u.id
       WHERE v.root_id<>u.id AND u.url LIKE '/uploads/mw/%'
       AND u.id=uuid_generate_v5(uuid_ns_url(), 'kaiwiki/archive/' || $1)`,
      [archive]
    );
    return movedTo(rows[0]?.url);
  }
  const name = legacyFileName(path);
  const id = name && (await importedFileId('파일:' + name));
  if (!id) return movedTo();
  const { rows } = await pool.query<{ url: string }>('SELECT url FROM uploads WHERE id=$1', [id]);
  return movedTo(rows[0]?.url);
}
