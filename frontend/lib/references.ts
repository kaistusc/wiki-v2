import { findTitle } from './documentLink';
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

export function referenceIndex(pages: (PageInfo & { content: string })[]) {
  const incoming = new Map<number, Set<number>>();
  const calls = new Map<number, Set<number>>();
  const paths = new Map(pages.map((p) => [p.path, p.id]));
  const titles = new Map(pages.map((p) => [p.title, p.id]));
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
      add(match[1] === 'wiki:' ? Number(match[2]) : titles.get(match[2].trim()));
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
