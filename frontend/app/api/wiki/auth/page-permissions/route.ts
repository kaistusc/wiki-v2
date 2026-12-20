import { NextResponse } from 'next/server';

import { calculatePermissions } from '@/lib/pageRules';
import { getGroups, currentUserId } from '@/lib/pageAccess';

export async function GET(req: Request) {
  const userId = await currentUserId();
  const loggedIn = Boolean(userId);
  const url = new URL(req.url);

  const pageId = url.searchParams.get('pageId');
  const path = url.searchParams.get('path') ?? '';
  const mode = url.searchParams.get('mode');

  if (!path && mode !== 'create') {
    return NextResponse.json(
      {
        loggedIn,
        canEdit: false,
        canCreate: false,
        canDelete: false,
        message: '권한 확인에 필요한 문서 경로가 없습니다.',
      },
      { status: 400 }
    );
  }

  try {
    const includeGroups = mode !== 'create';
    const groups = await getGroups(loggedIn ? userId : null, includeGroups);
    const result = calculatePermissions(
      groups.filter((group) => group.member),
      path
    );
    const editGroups =
      includeGroups && (!result.canEdit || mode === 'parent')
        ? groups
            .filter((group) => calculatePermissions([group], path).canEdit)
            .map((group) => group.name)
        : [];

    return NextResponse.json({
      loggedIn,
      pageId,
      path,
      ...result,
      editGroups,
      ...(!loggedIn && { message: '로그인이 필요합니다.' }),
    });
  } catch (error) {
    console.error('[page-permissions] failed:', error);

    return NextResponse.json(
      {
        loggedIn,
        canEdit: false,
        canCreate: false,
        canDelete: false,
        message: '권한 정보를 확인하지 못했습니다.',
      },
      { status: 500 }
    );
  }
}
