import { findTitle, wikiTitle } from './documentLink';
import { templateCalls } from './templateSyntax';
import { type PageInfo } from './organization';

// Imported redirects that kept their title were stored as a one-item numbered list.
export function redirectTarget(
  content: string,
  titles: { get(title: string): number | undefined }
): { id: number | undefined; hash: string } | null {
  const match = /^(?:#|1\.\s+)(?:넘겨주기|redirect)\s*:?\s*\[\[([^\]|]+)(?:\|[^\]]+)?\]\]$/i.exec(
    content.trim()
  );
  if (!match) return null;
  const saved = /^wiki:(\d+)(?:#(.*))?$/.exec(match[1]);
  if (saved) return { id: Number(saved[1]), hash: saved[2] ?? '' };
  const { page, hash } = findTitle(match[1].replace(/^missing:/, ''), titles);
  return { id: page, hash };
}

export function fileNames(content: string) {
  const pattern = /\[\[\s*:?\s*(?:파일|그림|file|image|미디어|media)\s*:([^\]|#\\]+)/gi;
  return new Set(Array.from(content.matchAll(pattern), (match) => wikiTitle(match[1])));
}

// New uploads may share a name, so only files of the old wiki are matched by name.
export function usesFile(
  page: { content: string; linked: string[]; names: Set<string> },
  file: { id: string; url: string; original_name: string; name?: string }
) {
  return (
    page.content.includes(file.url) ||
    page.linked.includes(file.id) ||
    (page.names.size > 0 &&
      file.url.startsWith('/uploads/mw/') &&
      page.names.has(file.name ?? wikiTitle(file.original_name)))
  );
}

export function referenceIndex(pages: (PageInfo & { content: string })[]) {
  const incoming = new Map<number, Set<number>>();
  const calls = new Map<number, Set<number>>();
  const paths = new Map(pages.map((p) => [p.path, p.id]));
  const titles = new Map(pages.map((p) => [p.title.normalize(), p.id]));
  const ids = new Set(pages.map((p) => p.id));
  const broken: number[] = [];
  for (const p of pages) {
    const redirect = redirectTarget(p.content, titles);
    if (redirect && !ids.has(redirect.id ?? 0)) broken.push(p.id);
    function add(id: number | undefined, template = false) {
      if (!id || id === p.id || !ids.has(id)) return;
      const index = template ? calls : incoming;
      if (!index.has(id)) index.set(id, new Set());
      index.get(id)!.add(p.id);
    }
    const text = p.content.replace(/```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]*`|<!--[\s\S]*?-->/g, '');
    for (const match of text.matchAll(/\[\[(wiki:|missing:)?([^\]|]+?)(?:\\?\|[^\]]*)?\]\]/g))
      add(match[1] === 'wiki:' ? parseInt(match[2]) : findTitle(match[2], titles).page);
    for (const match of text.matchAll(/(?:\]\(|href=["'])\/docs\/([^"'?#)\s]+)/g)) {
      try {
        add(paths.get(decodeURIComponent(match[1])));
      } catch {
        continue;
      }
    }
    for (const call of templateCalls(text)) add(titles.get(call.title), true);
  }
  return { incoming, calls, broken };
}
