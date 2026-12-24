import { devMode } from '@/lib/siteMode';

export const dynamic = 'force-dynamic';

export function GET() {
  const revision = process.env.KAI_RELEASE;
  if (!devMode || !revision || !/^[a-f0-9]{40}$/.test(revision)) {
    return new Response(null, { status: 404 });
  }
  return new Response(revision, { headers: { 'Cache-Control': 'no-store' } });
}
