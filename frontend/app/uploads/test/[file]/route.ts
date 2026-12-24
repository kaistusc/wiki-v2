import { devMode } from '@/lib/siteMode';
import { pool } from '@/lib/db';
export async function GET(_: Request, { params }: { params: Promise<{ file: string }> }) {
  if (!devMode) return new Response(null, { status: 404 });
  const { file } = await params;
  const { rows } = await pool.query(
    'SELECT data,mime_type FROM uploads JOIN test_blobs USING(id) WHERE stored_name=$1',
    [file]
  );
  if (!rows[0]) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(rows[0].data), {
    headers: {
      'Content-Type': rows[0].mime_type,
      'Content-Disposition':
        rows[0].mime_type === 'application/octet-stream' ? 'attachment' : 'inline',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
