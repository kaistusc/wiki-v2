'use client';
import { basePath } from '@/lib/siteMode';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

import Link from '@/components/WikiLink';
import PdfImport from '@/app/upload/PdfImport';
import WikiEditorWrapper from '@/components/WikiEditorWrapper';
import PermissionCheckingView from '@/components/PermissionCheckingView';
import PermissionDeniedView from '@/components/PermissionDeniedView';
import { useDocumentSave } from '@/components/useDocumentSave';

import TemplateForm from '../templates/new/TemplateForm';

type PermissionState = 'idle' | 'checking' | 'allowed' | 'denied' | 'error';

type PermissionResponse = {
  loggedIn: boolean;
  canEdit: boolean;
  canCreate: boolean;
  canDelete: boolean;
  message?: string;
};

export default function ClientPage({
  allPages,
  prefillTitle,
  form,
  templateMode = false,
  importPdf = false,
}: {
  allPages: { id: number; title: string; path: string }[];
  prefillTitle?: string;
  form?: string;
  templateMode?: boolean;
  importPdf?: boolean;
}) {
  const router = useRouter();
  const [parent, setParent] = useState('');

  const [permissionState, setPermissionState] = useState<PermissionState>('idle');

  const [permissionMessage, setPermissionMessage] = useState('새 문서를 만들 권한이 없습니다.');

  const markdown =
    form === 'minutes'
      ? '# 회의명\n\n## 회의 개요\n\n- 일시: \n- 장소: \n- 의장: \n- 서기: \n\n## 참석자\n\n## 보고 안건\n\n## 심의 안건\n\n### 제1호 안건\n\n- 제안 설명: \n- 의결 결과: \n\n## 폐회'
      : form === 'notice'
        ? '# 공고 제목\n\n## 공고 내용\n\n## 대상 및 기간\n\n## 문의처\n\n공고일: \n\n공고 기관: '
        : prefillTitle
          ? '# ' +
            prefillTitle +
            '\n' +
            (prefillTitle.startsWith('분류:') ? '' : '본문을 작성해주세요!')
          : '# 새 문서 만들기\n본문을 작성해주세요!';

  useEffect(() => {
    let ignore = false;

    async function checkCreatePermission() {
      try {
        setPermissionState('checking');

        const query = new URLSearchParams({
          path: '',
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
              ? '새 문서를 만들 권한이 없습니다.'
              : '새 문서를 만들려면 로그인이 필요합니다.'
          );
          setPermissionState('denied');
          return;
        }

        setPermissionState('allowed');
      } catch (error) {
        console.error('[ClientPage] permission check failed:', error);

        if (ignore) return;

        setPermissionMessage('권한 정보를 확인하지 못했습니다. 잠시 후 다시 시도해주세요.');
        setPermissionState('error');
      }
    }

    void checkCreatePermission();

    return () => {
      ignore = true;
    };
  }, []);

  const { draftControl, handleSave, saveDraft, dialog, settings } = useDocumentSave(
    allPages,
    parent,
    undefined,
    prefillTitle,
    templateMode || prefillTitle?.startsWith('틀:') ? undefined : setParent
  );

  if (permissionState === 'idle' || permissionState === 'checking') {
    return <PermissionCheckingView message="문서 생성 권한을 확인하는 중..." />;
  }

  if (permissionState === 'denied' || permissionState === 'error') {
    return (
      <PermissionDeniedView
        message={permissionMessage}
        onBack={() => {
          router.push('/');
        }}
      />
    );
  }

  const template = templateMode || prefillTitle?.startsWith('틀:');
  return (
    <>
      <header className="wiki-page-title">
        <h1>
          {template
            ? '새 틀 만들기'
            : importPdf
              ? '파일 올리기'
              : prefillTitle?.startsWith('분류:')
                ? '새 분류 만들기'
                : '새 문서 만들기'}
        </h1>
        {template && (
          <Link className="wiki-section-action" href="/templates">
            틀 모아보기
          </Link>
        )}
      </header>
      {dialog}
      {settings}
      {template ? (
        <TemplateForm pages={allPages} initialTitle={prefillTitle ?? ''} onSave={handleSave} />
      ) : importPdf ? (
        <PdfImport
          draftControl={draftControl}
          parent={parent}
          allPages={allPages}
          onSave={saveDraft}
        />
      ) : (
        <>
          {!prefillTitle && !form && (
            <p className="mb-3">
              양식으로 시작{' '}
              <a className="wiki-section-action" href="/write?form=minutes">
                회의록
              </a>{' '}
              <a className="wiki-section-action" href="/write?form=notice">
                공고
              </a>
            </p>
          )}
          <WikiEditorWrapper
            draftControl={draftControl}
            contextPath={parent}
            storedContent={markdown}
            allPages={allPages}
            onSave={handleSave}
            isNewPage={true}
          />
        </>
      )}
    </>
  );
}
