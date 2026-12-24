import { NextResponse } from 'next/server';

import { calculatePermissions, protectedAccess } from '@/lib/pageRules';
import { activeProtection } from '@/lib/policies';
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
    const groups = await getGroups(userId, includeGroups);
    const protectedPage = path ? await activeProtection(path) : undefined;
    const result = protectedAccess(
      groups.filter((g) => g.member),
      path,
      protectedPage?.groups
    );
    const editGroups = protectedPage
      ? [
          '관리자',
          ...groups
            .filter(
              (g) => protectedPage.groups.includes(g.id) && calculatePermissions([g], path).canEdit
            )
            .map((g) => g.name),
        ]
      : includeGroups && (!result.canEdit || mode === 'parent')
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
