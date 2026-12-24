import { basePath } from '@/lib/siteMode';
import type { Metadata } from 'next';
import Image from 'next/image';
import '@fontsource-variable/inter/wght.css';

import './globals.css';
import './categories.css';

import SpaceNavigation from '@/components/SpaceNavigation';
import { navigationPages } from '@/lib/pageSubset';
import { pageDirectory } from '@/lib/pageDirectory';
import { PagePermissionProvider } from '@/components/PagePermissions';
import Link from '@/components/WikiLink';
import WikiTabs from '@/components/WikiTabs';
import SearchBar from '@/components/SearchBar';
import WikiLoginButton from '@/components/WikiLoginButton';

export const metadata: Metadata = {
  title: '카이스트 백과사전',
  description: 'KAIST Encyclopedia',
};

const toolGroups = [
  {
    label: '작성 및 출력',
    links: [
      ['/write', '새 문서 만들기'],
      ['/upload', '파일 올리기'],
      ['/files', '파일 모아보기'],
      ['/special', '특수 문서 목록'],
    ],
    print: true,
  },
  {
    label: '틀',
    links: [
      ['/templates', '틀 모아보기'],
      ['/templates/new', '새 틀 만들기'],
    ],
  },
];

export const dynamic = 'force-dynamic';
export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const pages = await pageDirectory();
  const featured = (process.env.WIKI_FEATURED_CATEGORIES ?? '')
    .split(',')
    .map((n) => n.trim())
    .filter(Boolean);

  return (
    <html lang="ko" className="h-full">
      <body className={`font-sans antialiased text-[#54595D] h-full flex flex-col`}>
        {/* 시작!!*/}
        <div className="flex w-full min-h-screen relative items-start">
          {/* 좌측 사이드바 */}
          <aside className="w-[13em] shrink-0 pt-3 px-4 hidden md:block relative z-10">
            {/* 로고 */}
            <div className="mb-5 flex h-24 items-center justify-center">
              <Link href="/" className="block w-full max-w-[10rem]">
                <Image
                  unoptimized
                  src={basePath + '/logo.png'}
                  alt="KAIST WIKI Logo"
                  width={1000}
                  height={404}
                  className="h-auto w-full object-contain"
                  priority
                />
              </Link>
            </div>

            <SpaceNavigation featured={featured} {...navigationPages(pages)} />

            <nav aria-labelledby="wiki-tools" className="mb-6 ml-1 text-xs">
              <h3 id="wiki-tools" className="border-b border-[#c8ccd1] pb-1 font-bold">
                도구
              </h3>
              {toolGroups.map(({ label, links, print }) => (
                <section key={label} className="mt-3">
                  <h4 className="mb-1 font-semibold text-[#54595D]">{label}</h4>
                  <ul className="ml-1 space-y-1 text-[#0745AD]">
                    {links.map(([href, text]) => (
                      <li key={href}>
                        <Link href={href} className="hover:underline">
                          {text}
                        </Link>
                      </li>
                    ))}
                    {print && <li id="wiki-print-tool" className="empty:hidden" />}
                  </ul>
                </section>
              ))}
            </nav>
          </aside>

          <div className="flex-1 min-w-0 pt-4 pr-4 pb-10">
            {/* 로그인 */}
            <div className="flex justify-end gap-3 text-xs text-[#0745AD] mb-2 px-2 ">
              <Link href="/categories" className="mr-auto md:hidden">
                전체 분류 모아보기
              </Link>
              <WikiLoginButton />
            </div>

            <PagePermissionProvider>
              {/* 탭(Tab) & 검색창 영역 */}
              <div className="flex flex-col-reverse lg:flex-row items-end relative">
                <WikiTabs />
                <div className="mb-1 relative z-20">
                  <SearchBar />
                </div>
              </div>

              {/* 메인 콘텐츠 박스 */}
              <main className="bg-white border border-[#A7D7F9] p-8 min-h-[600px] relative -mt-[1px] z-0 shadow-sm">
                <div className="wiki-page">{children}</div>
              </main>
            </PagePermissionProvider>

            {/* 푸터 */}
            <footer className="mt-4 text-xs text-[#54595D] text-center leading-5 px-4">
              <nav
                aria-label="하단 바로가기"
                className="flex flex-wrap justify-center gap-x-4 text-[#0745ad] [&_a:hover]:underline"
              >
                <Link href="/">대문</Link>
                <Link href="/docs/allpages">전체 문서 목록</Link>
                <Link href="/recent">최근 변경</Link>
                <Link href="/special">특수 문서 목록</Link>
              </nav>
            </footer>
          </div>
        </div>
      </body>
    </html>
  );
}
