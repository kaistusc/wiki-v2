'use client';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';

import { devMode, basePath } from '@/lib/siteMode';


import './wikiTables.css';
import './importedPage.css';
import './wikiImages.css';
import type { TemplatePage } from '@/lib/templateSyntax';
import { configureLinks } from '@/lib/configureLinks';
import { restoreDateLines } from '@/lib/markdownDates';
import { sectionAnchor } from '@/lib/sections';

interface Props {
  editSections?: { title: string; level: number; start: number }[];
  version?: string;
  content: string;
  pages?: TemplatePage[];
}

export default function MarkdownViewer({ content, pages, editSections, version }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);

  // 같은 본문을 다시 렌더링할 때 React가 링크 속성을 덮어쓰지 않도록 한다.
  const markup = useMemo(() => ({ __html: content }), [content]);
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    configureLinks(container, pages);
    restoreDateLines(container);
    for (const el of container.querySelectorAll('a[href],img[src]')) {
      const attr = el.tagName === 'A' ? 'href' : 'src';
      const value = el.getAttribute(attr) || '';
      if (devMode && /^\/(?!\/|dev(?:\/|$))/.test(value)) el.setAttribute(attr, basePath + value);
    }
  }, [markup, pages]);

  useEffect(() => {
    // 아래 effect가 제목에 "편집" 링크를 붙이기 전에 제목 글자를 읽어 둔다.
    const headings = [
      ...(containerRef.current?.querySelectorAll('h1[id],h2[id],h3[id],h4[id],h5[id],h6[id]') ??
        []),
    ].map((h) => ({ id: h.id, text: h.textContent ?? '' }));
    const go = () => {
      const url = new URL(window.location.href);
      const section = url.searchParams.get('fromSection');
      if (section && url.searchParams.has('from')) {
        url.searchParams.delete('fromSection');
        if (!url.hash) url.hash = encodeURIComponent(section);
        window.history.replaceState(window.history.state, '', url);
      }
      const id = sectionAnchor(url.hash.slice(1), headings);
      if (id) {
        document.getElementById(id)?.scrollIntoView();
      } else if (section && url.searchParams.has('from')) {
        // Some old redirects point to an infobox label rather than a heading.
        const cells = containerRef.current?.querySelectorAll('th,td') ?? [];
        const label = [...cells].find((cell) => cell.textContent?.trim() === section);
        label?.scrollIntoView({ block: 'center' });
      }
    };
    go();
    window.addEventListener('hashchange', go);
    return () => window.removeEventListener('hashchange', go);
  }, [markup]);

  useEffect(() => {
    const root = containerRef.current;
    if (!root || !editSections || !version) return;
    const links: HTMLAnchorElement[] = [];
    let cursor = 0;
    for (const h of root.querySelectorAll('h1,h2,h3,h4,h5,h6')) {
      // 끼워 넣은 안건의 제목은 이 문서의 문단이 아니다.
      if (h.closest('.wiki-agenda')) continue;
      const label = h.textContent?.replace(/¶/g, '').trim();
      const i = editSections.findIndex(
        (s, index) => index >= cursor && s.level === Number(h.tagName[1]) && s.title === label
      );
      if (i === -1) continue;
      cursor = i + 1;
      const link = document.createElement('a');
      link.href =
        '?mode=edit&section=' + editSections[i].start + '&base=' + encodeURIComponent(version);
      link.className = 'wiki-section-action wiki-section-edit ml-2';
      link.setAttribute('aria-label', label + ' 문단 편집');
      link.innerText = '편집';
      h.append(link);
      links.push(link);
    }
    return () => links.forEach((a) => a.remove());
  }, [markup, editSections, version]);

  useEffect(() => {
    const container = containerRef.current;
    const preview = previewRef.current;
    if (!container || !preview) return;

    let hideTimer: number | undefined;
    const keepOpen = () => window.clearTimeout(hideTimer);
    const close = () => {
      keepOpen();
      preview.hidden = true;
    };
    const scheduleClose = () => {
      keepOpen();
      hideTimer = window.setTimeout(close, 220);
    };
    const reference = (event: Event) =>
      event.target instanceof Element
        ? event.target.closest<HTMLAnchorElement>('a[href^="#fn"]:not([href^="#fnref"])')
        : null;

    const show = (event: Event) => {
      const link = reference(event);
      if (!link || link.closest('.footnotes')) return;
      // 끼워 넣은 안건의 각주는 fn1-<안건 이름> 모양이다.
      const [, id, number] = link.getAttribute('href')?.match(/^#(fn(\d+)(?:-.*)?)$/) ?? [];
      if (!id) return;
      const note = container.querySelector<HTMLElement>('#' + CSS.escape(id));
      if (!note) return;

      keepOpen();
      // 이미 렌더링된 서식을 유지하고, 본문 복귀 링크와 중복 ID만 제거한다.
      const body = document.createElement('div');
      for (const node of note.childNodes) body.append(node.cloneNode(true));
      body
        .querySelectorAll(
          'a.footnote-backref, a[data-footnote-backref], a.reversefootnote, a[href^="#fnref"]'
        )
        .forEach((el) => el.remove());
      body.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
      const label = document.createElement('strong');
      label.textContent = `[${number}]`;
      preview.replaceChildren(label, body);
      preview.hidden = false;
      const rect = link.getBoundingClientRect();
      preview.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - preview.offsetWidth - 12))}px`;
      const below = rect.bottom + 6;
      preview.style.top = `${below + preview.offsetHeight <= window.innerHeight - 8 ? below : Math.max(8, rect.top - preview.offsetHeight - 6)}px`;
    };
    const leave = (event: Event) => {
      if (reference(event)) scheduleClose();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };

    // 각주 링크 클릭 처리 (백링크 스크롤)
    const handleClick = (e: MouseEvent) => {
      const link = e.target instanceof Element ? e.target.closest('a') : null;
      const href = link?.getAttribute('href');
      if (!href || !/^#fnref\d+(?::\d+)?(?:-.*)?$/.test(href)) return;

      const targetEl = document.getElementById(href.slice(1));
      if (targetEl) {
        e.preventDefault();
        window.history.pushState(null, '', href);
        const targetRect = targetEl.getBoundingClientRect();
        const absoluteTop = targetRect.top + window.scrollY;

        window.scrollTo({
          top: Math.max(0, absoluteTop - 90), // 헤더 여백 고려
          behavior: 'smooth',
        });
      }
    };

    const controller = new AbortController();
    const { signal } = controller;
    container.addEventListener('mouseover', show, { signal });
    container.addEventListener('mouseout', leave, { signal });
    container.addEventListener('focusin', show, { signal });
    container.addEventListener('focusout', leave, { signal });
    container.addEventListener('click', close, { signal });
    container.addEventListener('click', handleClick, { signal });
    preview.addEventListener('mouseenter', keepOpen, { signal });
    preview.addEventListener('mouseleave', scheduleClose, { signal });
    preview.addEventListener('focusin', keepOpen, { signal });
    preview.addEventListener('focusout', scheduleClose, { signal });
    window.addEventListener('keydown', escape, { signal });
    window.addEventListener('scroll', close, { signal });
    window.addEventListener('resize', close, { signal });

    return () => {
      close();
      controller.abort();
    };
  }, [content]);

  return (
    <div className="relative">
      {/* 마크다운 HTML */}
      <div
        ref={containerRef}
        className="wiki-prose prose max-w-none text-[16px] leading-relaxed text-gray-800"
        dangerouslySetInnerHTML={markup}
      />

      <div ref={previewRef} className="wiki-footnote-preview" hidden />
    </div>
  );
}
