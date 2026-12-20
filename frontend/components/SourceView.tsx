'use client';

import { usePathname } from 'next/navigation';

import Link from '@/components/WikiLink';

import { usePagePermissions } from './PagePermissions';

export default function SourceView({ title, content }: { title: string; content: string }) {
  const permissions = usePagePermissions();
  const pathname = usePathname();

  return (
    <section>
      <h1 className="border-b border-gray-200 pb-3 text-3xl font-bold tracking-tight text-gray-900 break-words">
        {title} <span className="text-xl font-normal text-gray-600">원문 보기</span>
      </h1>
      <div className="my-3 leading-6">
        <label htmlFor="wiki-source">문서의 원본을 보거나 복사할 수 있습니다.</label>{' '}
        {permissions?.canEdit ? (
          <span>
            수정하려면 ‘
            <Link className="text-[#0745AD] hover:underline" href={`${pathname}?mode=edit`}>
              편집
            </Link>
            ’ 탭을 선택하세요.
          </span>
        ) : permissions ? (
          <p className="mt-2 border-l-4 border-amber-400 bg-amber-50 px-3 py-2 text-gray-800">
            문서 편집 작업을 수행할 권한이 없습니다. 다음 이유를 확인해주세요:
            <br />
            {permissions.editGroups.length ? (
              <>
                요청한 작업은 다음 권한을 가진 사용자에게 제한됩니다:{' '}
                <strong>{permissions.editGroups.join(', ')}</strong>
              </>
            ) : (
              '이 문서를 편집할 수 있는 사용자 그룹이 없습니다.'
            )}
          </p>
        ) : permissions === null ? (
          <p>편집 권한을 확인하지 못했습니다.</p>
        ) : null}
      </div>
      <textarea
        id="wiki-source"
        readOnly
        spellCheck={false}
        value={content}
        className="block h-[60vh] min-h-64 w-full resize-y border border-[#a2a9b1] p-3 font-mono text-sm leading-6 text-[#202122] focus:outline-[#36c]"
      />
      <p className="mt-3 break-words">
        <Link href={pathname} className="text-[#0745AD] hover:underline">
          {title}
        </Link>
        으로 돌아가기
      </p>
    </section>
  );
}
