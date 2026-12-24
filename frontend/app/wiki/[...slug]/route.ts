import { legacyWikiPath } from '@/lib/legacyWiki';
import { pageDirectory } from '@/lib/pageDirectory';

export async function GET(_: Request, { params }: { params: Promise<{ slug: string[] }> }) {
  const headers = { 'Cache-Control': 'private, no-store' };
  if (process.env.WIKI_MEDIAWIKI_COMPAT === '1') {
    const { slug } = await params;
    const location = legacyWikiPath(slug.join('/'), await pageDirectory());
    if (location)
      return new Response(null, { status: 307, headers: { ...headers, Location: location } });
  }
  return new Response(null, { status: 404, headers });
}
