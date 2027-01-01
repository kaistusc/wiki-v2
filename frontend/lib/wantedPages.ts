import { systemLists } from './dynamicList';
import { findTitle, missingDocumentTitle, wikiTitle } from './documentLink';
import { templateCalls } from './templateSyntax';

// Sections of the same page, files, categories and special pages are not written as documents.
const notWanted = /^(?:$|#|(?:wiki|분류|파일|특수):)/;

type Ref = { title: string; path: string };
export function analyzeWantedPages(allPages: { title: string; path: string; content?: string }[]) {
  const existingTitles = new Map(allPages.map((p) => [p.title.normalize(), p]));
  const existingPaths = new Set(allPages.map((p) => decodeURIComponent(p.path)));

  const wantedLinks = new Map<string, Ref[]>();
  const wantedTemplates = new Map<string, Ref[]>();

  allPages.forEach((page) => {
    const content = (page.content || '').replace(/```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]*`/g, '');
    const ref = { title: page.title, path: page.path };

    // [[PageName]] 형식
    const wikiLinkRegex = /\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g;
    let linkMatch;
    while ((linkMatch = wikiLinkRegex.exec(content)) !== null) {
      const raw = linkMatch[1]
        .trim()
        .replace(/^missing:/, '')
        .replace(/\\$/, '');
      const target = wikiTitle(raw).replace(/#.+$/, '').trim();
      if (!notWanted.test(target) && !findTitle(raw, existingTitles).page) {
        if (!wantedLinks.has(target)) wantedLinks.set(target, []);
        if (!wantedLinks.get(target)!.includes(ref)) wantedLinks.get(target)!.push(ref);
      }
    }

    // []() 형식
    const mdLinkRegex = /\[([^\]]+)\]\(([^)]+)\)/g;
    let mdMatch;
    while ((mdMatch = mdLinkRegex.exec(content)) !== null) {
      const href = mdMatch[2].trim();
      const missing = missingDocumentTitle(href);
      if (!missing && href.startsWith('/docs/')) continue;
      let target = missing;
      if (!target) {
        try {
          target = decodeURIComponent(href);
        } catch {
          continue;
        }
      }

      const isInvalidTarget =
        target.startsWith('http') ||
        target.startsWith('//') ||
        target.startsWith('mailto:') ||
        target.startsWith('/uploads/') ||
        /\.(png|jpe?g|gif|svg|webp|txt|pdf|zip|docx?|xlsx?)$/i.test(target) ||
        /^[a-zA-Z0-9-]+\.[a-zA-Z]{2,}/.test(target);

      if (
        !isInvalidTarget &&
        !notWanted.test(wikiTitle(target)) &&
        !findTitle(target, existingTitles).page &&
        !existingPaths.has(target)
      ) {
        if (!wantedLinks.has(target)) wantedLinks.set(target, []);
        if (!wantedLinks.get(target)!.includes(ref)) wantedLinks.get(target)!.push(ref);
      }
    }

    for (const { title: targetTemplate } of templateCalls(content)) {
      if (systemLists.includes(targetTemplate)) continue;
      if (!existingTitles.has(targetTemplate) && !existingPaths.has(targetTemplate)) {
        if (!wantedTemplates.has(targetTemplate)) wantedTemplates.set(targetTemplate, []);
        if (!wantedTemplates.get(targetTemplate)!.includes(ref)) {
          wantedTemplates.get(targetTemplate)!.push(ref);
        }
      }
    }
  });

  const sortMap = (map: Map<string, Ref[]>) =>
    Array.from(map.entries())
      .map(([name, refs]) => ({ name, refs, count: refs.length }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ko'));

  return {
    missingLinks: sortMap(wantedLinks),
    missingTemplates: sortMap(wantedTemplates),
  };
}
