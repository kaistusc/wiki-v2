import path from 'path';
import fs from 'fs/promises';
import crypto from 'crypto';

import { NextResponse } from 'next/server';

import { canUpdateFile, ensureFiles } from '@/lib/files';
import { currentUserId } from '@/lib/pageAccess';
import { pool } from '@/lib/db';

export async function POST(req: Request) {
  if (process.env.NEXT_PUBLIC_KAI_DEV === '1')
    return (await import('@/lib/testUpload')).testUpload(req);
  try {
    const author = await currentUserId();
    if (!author) return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
    const formData = await req.formData();
    const file = formData.get('file') as File | null;

    if (!(file instanceof File) || !file.name) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 });
    }

    const root = String(formData.get('root') ?? '');
    const message = String(formData.get('message') ?? '')
      .trim()
      .slice(0, 200);
    if (root && !(await canUpdateFile(root)))
      return NextResponse.json({ error: '권한이 없습니다.' }, { status: 403 });
    await ensureFiles();
    const buffer = Buffer.from(await file.arrayBuffer());
    const requested = path.extname(file.name).toLowerCase();
    // Active documents must not execute under the wiki's origin.
    const ext = /^\.(?:html?|xhtml|svgz?|mht|xml|js|mjs|shtml|xsl)$/.test(requested)
      ? '.bin'
      : requested;

    const id = crypto.randomUUID();
    const storedName = `${id}${ext}`;

    const now = new Date();
    const year = now.getFullYear().toString();
    const month = String(now.getMonth() + 1).padStart(2, '0');

    const relativeDir = path.join('uploads', year, month);
    const absoluteDir = path.join(process.cwd(), 'public', relativeDir);

    await fs.mkdir(absoluteDir, { recursive: true });

    const relativePath = path.join(relativeDir, storedName);
    const absolutePath = path.join(process.cwd(), 'public', relativePath);

    await fs.writeFile(absolutePath, buffer);

    const url = `/${relativePath.replace(/\\/g, '/')}`;

    const result = await pool.query(
      `
      WITH added AS (
        INSERT INTO uploads(original_name, stored_name, mime_type, size, path, url)
        VALUES ($1,$2,$3,$4,$5,$6) RETURNING id
      )
      INSERT INTO wiki_file_versions(upload_id,root_id,author_id,message)
      SELECT id,coalesce($7::uuid,id),$8,$9 FROM added RETURNING root_id`,
      [
        file.name,
        storedName,
        file.type,
        buffer.length,
        relativePath,
        url,
        root || null,
        author,
        message,
      ]
    );
    return NextResponse.json({ url, id: result.rows[0].root_id });
  } catch (err) {
    console.error('[upload]', err);
    return NextResponse.json({ error: 'Upload failed' }, { status: 500 });
  }
}
