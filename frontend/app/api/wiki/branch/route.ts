import { pageDirectory } from '@/lib/pageDirectory';

export async function GET(request: Request) {
  const root = new URL(request.url).searchParams.get('root');
  if (!root || root.includes('/')) return Response.json([], { status: 400 });
  const pages = await pageDirectory();
  return Response.json(
    pages.filter((p) => p.path === root || p.path.startsWith(root + '/')),
    {
      headers: { 'Cache-Control': 'private, no-store' },
    }
  );
}
