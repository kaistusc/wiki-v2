import { pool } from '@/lib/db';
import { importedFileId } from '@/lib/files';
import { importedMode } from '@/lib/importedPage';
import { movedTo } from '@/lib/legacyRedirect';
import { legacyFileName } from '@/lib/legacyWiki';

export async function GET(_: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const name = importedMode() && legacyFileName((await params).path);
  const id = name && (await importedFileId('파일:' + name));
  if (!id) return movedTo();
  const { rows } = await pool.query<{ url: string }>('SELECT url FROM uploads WHERE id=$1', [id]);
  return movedTo(rows[0]?.url);
}
