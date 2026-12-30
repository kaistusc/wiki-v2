'use client';

import { useEffect, useState } from 'react';

import { headingNumbers } from '@/lib/headingNumbers';

interface TocItem {
  id: string;
  text: string;
  level: number;
  number: string;
}

export default function TableOfContents({ content }: { content: string }) {
  const [toc, setToc] = useState<TocItem[]>([]);
  const [isOpen, setIsOpen] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => {
      const viewerContent = document.querySelector('.wiki-prose');
      if (!viewerContent) return;

      const headings = viewerContent.querySelectorAll('h1, h2, h3, h4, h5, h6');
      const items: Omit<TocItem, 'number'>[] = [];

      headings.forEach((heading) => {
        // ¶ 제거하고 양쪽 공백 제거
        const copy = heading.cloneNode(true) as HTMLElement;
        copy.querySelector('.wiki-section-edit')?.remove();
        const text = copy.textContent?.replace(/¶/g, '').trim() || '';
        const id = heading.id; // 뷰어가 자동으로 생성한 id 속성 사용
        const level = parseInt(heading.tagName.substring(1));

        if (!text || !id) return;

        items.push({ id, text, level });
      });

      const numbers = headingNumbers(items.map((item) => item.level));
      setToc(items.map((item, i) => ({ ...item, number: numbers[i] })));
    }, 200);

    return () => clearTimeout(timer);
  }, [content]); // content가 바뀌면 목차도 다시 계산

  // 제목이 4개 미만이면 숨김
  if (toc.length < 4) return null;

  return (
    <div className="lg:sticky lg:top-4 border border-[#A3A9B1] bg-[#F8F9FA] p-3 text-sm rounded-sm w-1/2 lg:w-auto max-h-[calc(100vh-2rem)] flex flex-col">
      <div className="flex justify-between items-center mb-2">
        <span className="font-bold text-center w-full">목차</span>
        <button
          onClick={() => setIsOpen(!isOpen)}
          className="text-[#0645ad] text-xs hover:underline whitespace-nowrap ml-2"
        >
          [{isOpen ? '숨기기' : '보이기'}]
        </button>
      </div>

      {isOpen && (
        <ul className="list-none m-0 pl-1 min-h-0 overflow-y-auto wrap-anywhere">
          {toc.map((item, index) => (
            <li
              key={index}
              className="my-1 leading-tight"
              style={{ paddingLeft: item.number.split('.').length - 1 + 'rem' }}
            >
              <a
                href={`#${item.id}`}
                className="text-[#0645ad] hover:underline flex items-start gap-1 items-center"
                onClick={(e) => {
                  e.preventDefault();
                  document.getElementById(item.id)?.scrollIntoView({ behavior: 'smooth' });
                }}
              >
                <span className="text-gray-500 text-xs mr-1 min-w-[1.5em]">{item.number}</span>
                <span>{item.text}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
