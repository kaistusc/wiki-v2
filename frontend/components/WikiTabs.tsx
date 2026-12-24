'use client';

import { useParams, usePathname, useSearchParams } from 'next/navigation';

import Link from '@/components/WikiLink';

import { usePagePermissions } from './PagePermissions';

export default function WikiTabs() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const { slug } = useParams();
  const isHome = pathname === '/';
  const isDocument = pathname.startsWith('/docs/') && Array.isArray(slug) && slug.at(-1) !== '_new';
  const permissions = usePagePermissions();
  const tabs = [
    { mode: '', label: '읽기' },
    ...(!isHome && permissions?.canEdit ? [{ mode: 'edit', label: '편집' }] : []),
    ...(isDocument ? [{ mode: 'source', label: '원문 보기' }] : []),
    ...(isHome ? [] : [{ mode: 'history', label: '역사 보기' }]),
  ];
  const debating = isDocument && searchParams.get('mode') === 'debate';
  const current = debating
    ? undefined
    : (tabs.find((tab) => tab.mode === searchParams.get('mode')) ?? tabs[0]);

  const activeClass =
    'px-1 sm:px-2 flex items-center bg-white border border-[#A7D7F9] border-b-white border-t-white text-sm font-bold text-gray-900 cursor-default';

  const inactiveClass =
    'px-1 sm:px-2 flex items-center bg-gradient-to-b from-[#fbfbfb] to-[#f0f0f0] border border-[#A7D7F9] border-t-white text-sm text-[#0745AD] hover:bg-white transition-colors';

  if (pathname.startsWith('/users/')) {
    return (
      <nav className="flex h-8 z-10 w-full" aria-label="사용자 메뉴">
        <Link href={pathname} className={activeClass}>
          사용자
        </Link>
        <a href="#debates" className={inactiveClass}>
          토론
        </a>
        <a href="#contributions" className={inactiveClass}>
          기여
        </a>
      </nav>
    );
  }
  return (
    <div className="flex h-8 z-10 w-full whitespace-nowrap overflow-x-auto">
      <Link href={pathname} className={debating ? inactiveClass : activeClass}>
        {isHome
          ? '대문'
          : Array.isArray(slug) && /^(?:틀:|%ED%8B%80(?:%3A|:))/i.test(slug.at(-1) ?? '')
            ? '틀'
            : Array.isArray(slug) &&
                /^(?:분류:|%EB%B6%84%EB%A5%98(?:%3A|:))/i.test(slug.at(-1) ?? '')
              ? '분류'
              : '문서'}
      </Link>

      {isDocument && (
        <Link
          href={`${pathname}?mode=debate`}
          aria-current={debating ? 'page' : undefined}
          className={debating ? activeClass : inactiveClass}
        >
          토론
        </Link>
      )}

      <div className="flex-1"></div>

      <nav aria-label="문서 작업" className="flex lg:mr-4">
        {tabs.map((tab) => (
          <Link
            key={tab.mode}
            href={tab.mode ? `${pathname}?mode=${tab.mode}` : pathname}
            aria-current={current === tab ? 'page' : undefined}
            className={current === tab ? activeClass : inactiveClass}
          >
            {tab.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
