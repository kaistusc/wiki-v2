import { legacyResponse } from '@/lib/legacyRedirect';

export async function GET(req: Request) {
  return legacyResponse('', req);
}
