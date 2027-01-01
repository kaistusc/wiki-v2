import { legacyResponse } from '@/lib/legacyRedirect';

export async function GET(req: Request, { params }: { params: Promise<{ slug?: string[] }> }) {
  return legacyResponse(((await params).slug ?? []).join('/'), req);
}
