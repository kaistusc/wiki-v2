// Mounted at app/uploads/mw/[file]/route.ts behind preview-proxy.ts.
import { pool } from '@/lib/db';
import { open } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { fetchWikiUserProfile } from '@/lib/wikiProfile';
import { cookies } from 'next/headers';

export async function GET(_: Request, { params }: { params: Promise<{file:string}> }) {
  const token=(await cookies()).get('wikijs_token')?.value;
  if (!token || Number((await fetchWikiUserProfile(token))?.id)!==1) return new Response(null,{status:401});
  const {file}=await params;
  if(!/^[0-9a-f-]{36}(?:\.[a-z0-9]{1,10})?$/.test(file)) return new Response(null,{status:404});
  const {rows}=await pool.query('SELECT mime_type,size FROM uploads WHERE stored_name=$1 AND url=$2',[file,'/uploads/mw/'+file]);
  if (!rows.length) return new Response(null,{status:404});
  const f=await open(join(homedir(),'wiki-migration-data/rehearsal-20261222/uploads/mw',file),'r');
  const type=rows[0].mime_type;
  const inline=/^(image\/(png|jpeg|gif|webp)|application\/pdf)$/.test(type);
  return new Response(Readable.toWeb(f.createReadStream()) as ReadableStream,{
    headers:{'Content-Type':inline?type:'application/octet-stream','Content-Length':String(rows[0].size),
      'Content-Disposition':inline?'inline':'attachment','Cache-Control':'private, no-store',
      'X-Content-Type-Options':'nosniff','Content-Security-Policy':"sandbox; default-src 'none'"}
  });
}
