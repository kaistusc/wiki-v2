'use client';

import Link from '@/components/WikiLink';

export default function PermissionDeniedView({
  onBack,
  message = '이 작업을 수행할 권한이 없습니다.',
  editGroups,
}: {
  onBack: () => void;
  message?: string;
  editGroups?: string[];
}) {
  return (
    <section className="text-[#202122] leading-relaxed">
      <header className="wiki-category-title">
        <h1>권한 없음</h1>
      </header>
      <p className="my-4">{message}</p>
      {editGroups?.length ? (
        <p>
          이 문서를 편집할 수 있는 사용자 그룹은 <strong>{editGroups.join(', ')}</strong>입니다.
        </p>
      ) : (
        <p>작업에 필요한 권한은 문서마다 다릅니다. 권한이 필요하면 관리자에게 문의해 주세요.</p>
      )}
      <nav className="mt-6" aria-label="다른 페이지로 이동">
        <ul className="wiki-category-links text-[#0645ad]">
          <li>
            <button type="button" onClick={onBack} className="cursor-pointer hover:underline">
              돌아가기
            </button>
          </li>
          <li>
            <Link href="/" className="hover:underline">
              대문
            </Link>
          </li>
          <li>
            <Link href="/docs/allpages" className="hover:underline">
              전체 문서 목록
            </Link>
          </li>
        </ul>
      </nav>
    </section>
  );
}
