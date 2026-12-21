import { templateCalls } from './templateSyntax';
import { type PageInfo } from './organization';

export function redirectId(content: string) {
  const match = /^#(?:넘겨주기|redirect)\s+\[\[wiki:(\d+)(?:\|[^\]]+)?\]\]$/i.exec(content.trim());
  return match ? Number(match[1]) : null;
}

export function referenceIndex(pages: (PageInfo & { content: string })[]) {
  const incoming = new Map<number, Set<number>>();
  const calls = new Map<number, Set<number>>();
  const paths = new Map(pages.map((p) => [p.path, p.id]));
  const titles = new Map(pages.map((p) => [p.title, p.id]));
  const ids = new Set(pages.map((p) => p.id));
  const broken: number[] = [];
  for (const p of pages) {
    const redirect = redirectId(p.content);
    if (redirect !== null && !ids.has(redirect)) broken.push(p.id);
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
