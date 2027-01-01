'use client';
import { basePath } from '@/lib/siteMode';

import { useParams, useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

import PermissionCheckingView from '@/components/PermissionCheckingView';
import PermissionDeniedView from '@/components/PermissionDeniedView';
import WikiEditorWrapper from '@/components/WikiEditorWrapper';
import Link from '@/components/WikiLink';
import { useDocumentSave } from '@/components/useDocumentSave';
import { decodeSlug } from '@/lib/parseMarkdown';

type PermissionState = 'idle' | 'checking' | 'allowed' | 'denied' | 'error';

type PermissionResponse = {
  loggedIn: boolean;
  canEdit: boolean;
  canCreate: boolean;
  canDelete: boolean;
  message?: string;
};

export default function NewPageEditorClient({
  allPages,
  initialTitle,
  initialBody,
}: {
  allPages: { id: number; title: string; path: string }[];
  initialTitle?: string;
  initialBody?: string;
}) {
  const router = useRouter();
  const params = useParams();

  const [permissionState, setPermissionState] = useState<PermissionState>('idle');

  const [permissionMessage, setPermissionMessage] = useState(
    '이 위치에 새 문서를 만들 권한이 없습니다.'
  );

  const slugList = useMemo(() => {
    const rawSlug = params.slug;

    if (!Array.isArray(rawSlug)) {
      return [];
    }

    return decodeSlug(rawSlug.slice(0, -1));
  }, [params.slug]);

  const parentPath = slugList.join('/');
  const [selectedParent, setParent] = useState(parentPath);

  const markdown = initialTitle
    ? '# ' +
      initialTitle +
      '\n' +
      (initialBody ?? (initialTitle.startsWith('분류:') ? '' : '본문을 작성해주세요!'))
    : '# 새 문서 만들기\n본문을 작성해주세요!';

  useEffect(() => {
    let ignore = false;

    async function checkCreatePermission() {
      try {
        setPermissionState('checking');

        const query = new URLSearchParams({
          path: parentPath,
          mode: 'create',
        });

        const res = await fetch(`${basePath}/api/wiki/auth/page-permissions?${query.toString()}`, {
          method: 'GET',
          cache: 'no-store',
        });

        const data = (await res.json().catch(() => null)) as PermissionResponse | null;

        if (ignore) return;

        if (!res.ok || !data) {
          setPermissionMessage(data?.message ?? '권한 정보를 불러오지 못했습니다.');
          setPermissionState('error');
          return;
        }

        if (!data.canCreate) {
          setPermissionMessage(
            data.loggedIn
              ? '이 위치에 새 문서를 만들 권한이 없습니다.'
              : '새 문서를 만들려면 로그인이 필요합니다.'
          );
          setPermissionState('denied');
          return;
        }

        setPermissionState('allowed');
      } catch (error) {
        console.error('[NewPageEditorClient] permission check failed:', error);

        if (ignore) return;

        setPermissionMessage('권한 정보를 확인하지 못했습니다. 잠시 후 다시 시도해주세요.');
        setPermissionState('error');
      }
    }

    void checkCreatePermission();

    return () => {
      ignore = true;
    };
  }, [parentPath]);

  const { draftControl, handleSave, dialog, settings } = useDocumentSave(
    allPages,
    selectedParent,
    undefined,
    initialTitle,
    setParent
  );

  if (permissionState === 'idle' || permissionState === 'checking') {
    return <PermissionCheckingView message="문서 생성 권한을 확인하는 중..." />;
  }

  if (permissionState === 'denied' || permissionState === 'error') {
    return (
      <PermissionDeniedView
        message={permissionMessage}
        onBack={() => {
          if (parentPath) {
            router.push(`/docs/${parentPath}`);
            return;
          }

          router.push('/');
        }}
      />
    );
  }

  return (
    <>
      {dialog}
      {settings}
      {initialBody && (
        <p className="mb-2 text-sm">
          양식은 참고용입니다. 안건에 맞게 자유롭게 고치세요.{' '}
          <Link className="text-[#0645ad] hover:underline" href="/docs/도움말:회의-안건지-작성하기">
            작성 방법 보기
          </Link>
        </p>
      )}
      <WikiEditorWrapper
        draftControl={draftControl}
        contextPath={selectedParent}
        storedContent={markdown}
        allPages={allPages}
        onSave={handleSave}
        isNewPage={true}
      />
    </>
  );
}
