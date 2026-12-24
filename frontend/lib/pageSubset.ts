import { missingDocumentTitle } from './documentLink';
import type { PageInfo } from './organization';

function classified(p: PageInfo) {
  return p.title.startsWith('분류:') || !!p.tags?.length;
}

export function navigationPages(pages: PageInfo[]) {
  const roots = new Set<string>();
  for (const p of pages) if (p.path.includes('/')) roots.add(p.path.split('/')[0]);
  return { roots: Array.from(roots), pages: pages.filter(classified) };
}

export function readerPages(pages: PageInfo[], path: string, html: string) {
  if (html.includes('[[')) return pages;
  const linked = new Set<string>();
  for (const [, href] of html.matchAll(/href=["'](\/write\?title=[^"']*)["']/g)) {
    const name = missingDocumentTitle(href);
    if (name) linked.add(name.trim().normalize());
  }
  return pages.filter(
    (p) =>
      classified(p) ||
      p.path === path ||
      p.path.startsWith(path + '/') ||
      path.startsWith(p.path + '/') ||
      linked.has(p.title.trim().normalize())
  );
}
