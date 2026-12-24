import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

import { fetchWikiUserProfile } from '@/lib/wikiProfile';

export async function GET() {
  const token = (await cookies()).get('wikijs_token')?.value;
  const profile = token ? await fetchWikiUserProfile(token) : null;
  if (!profile?.id) return NextResponse.json({ loggedIn: false, user: null });
  return NextResponse.json({
    loggedIn: true,
    user: {
      id: String(profile.id),
      name: profile.name || '사용자 #' + profile.id,
      href: '/users/' + profile.id,
    },
  });
}
