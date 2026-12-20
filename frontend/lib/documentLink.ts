import type { TemplatePage } from './templateSyntax';

export function documentLink(title: string, label: string, path?: string) {
  const text = (label.trim() || title).replace(/[\\[\]*_`<>~]/g, '\\$&');
  const href = path
    ? '/docs/' + path.split('/').map(encodeURIComponent).join('/')
    : '/write?title=' + encodeURIComponent(title);
  return '[' + text + '](' + href.replaceAll('(', '%28').replaceAll(')', '%29') + ')';
}

function searchKey(text: string) {
  return text
    .replace(/[^a-zA-Z0-9가-힣ㄱ-ㅎㅏ-ㅣ\u1100-\u11ff]/g, '')
    .normalize('NFC')
    .toLowerCase();
}

export function matchingDocuments<T extends TemplatePage>(
  pages: T[],
  query: string,
  composing = false
) {
  const key = searchKey(query);
  if (!query.trim()) return pages;
  const term = composing ? key.normalize('NFKD') : key;
  const buckets: T[][] = [[], [], [], []];
  for (const page of pages) {
    const title = searchKey(page.title);
    const candidate = composing ? title.normalize('NFKD') : title;
    const path = searchKey(page.path);
    if (!term) {
      if ((page.title + ' ' + page.path).toLowerCase().includes(query.trim().toLowerCase()))
        buckets[2].push(page);
    } else if (candidate === term) buckets[0].push(page);
    else if (candidate.startsWith(term)) buckets[1].push(page);
    else if (candidate.includes(term)) buckets[2].push(page);
    else if ((composing ? path.normalize('NFKD') : path).includes(term)) buckets[3].push(page);
  }
  return buckets.flat();
}

export function documentMatches(pages: TemplatePage[], query: string, composing = false) {
  const title = query.trim();
  const key = searchKey(title);
  if (!key) return { missing: '', matches: pages.slice(0, 50) };
  const matches = matchingDocuments(pages, query, composing);
  const exact =
    matches.find((p) => p.title === title) ?? matches.find((p) => searchKey(p.title) === key);
  return {
    missing: exact || composing ? '' : title,
    matches: (exact ? [exact, ...matches.filter((p) => p !== exact)] : matches).slice(0, 50),
  };
}
export function mergeDocumentResults<T extends TemplatePage & { id: number }>(
  pages: T[],
  query: string,
  results: (TemplatePage & { id: number; description: string; locale: string })[]
) {
  const byPath = new Map(results.map((p) => [p.path, p]));
  const local = matchingDocuments(pages, query).map(
    (p) =>
      byPath.get(p.path) ?? {
        id: p.id,
        path: p.path,
        title: p.title,
        description: '',
        locale: 'en',
      }
  );
  const paths = new Set(local.map((p) => p.path));
  return [...local, ...results.filter((p) => !paths.has(p.path))];
}

export function missingDocumentTitle(href: string) {
  if (!href.startsWith('/write?title=')) return null;
  return new URLSearchParams(href.slice(7)).get('title');
}

export function wikiReference(title: string, label = '') {
  const name = title.trim();
  const alias = label.trim();
  return '[[' + name + (alias && alias !== name ? ':' + alias : '') + ']]';
}

export function parseReference(token: string) {
  const raw = token.trim().replaceAll('\\|', '|');
  const split = raw.includes('|')
    ? raw.indexOf('|')
    : raw.indexOf(':', raw.startsWith('틀:') ? 2 : 0);
  const title = (split < 0 ? raw : raw.slice(0, split)).trim().normalize('NFC');
  return { title, label: (split < 0 ? '' : raw.slice(split + 1).trim()) || title };
}

export function isDocumentItem(item: string) {
  return (
    /^\[\[[^\[\]\n]+\]\]$/.test(item) ||
    /^\[(?:\\.|[^\]\\])*\]\(\/(?:docs\/|write\?title=)[^\s()]+\)$/.test(item)
  );
}

export function shortDocumentLinks(source: string, pages: TemplatePage[]) {
  let titles: Map<string, string> | undefined;
  const seen = new Set<string>();
  const ambiguous = new Set<string>();
  for (const p of pages) {
    if (seen.has(p.title)) ambiguous.add(p.title);
    seen.add(p.title);
  }
  return source.replace(
    /(?<!!)\[((?:\\.|[^\]\\\n])*)\]\((\/(?:docs\/|write\?title=)[^\s()]+)\)/g,
    (raw, label: string, href: string) => {
      let title = missingDocumentTitle(href);
      if (!title) {
        titles ??= new Map(pages.map((p) => [p.path, p.title]));
        try {
          title = titles.get(decodeURIComponent(href.slice(6))) ?? null;
        } catch {
          return raw;
        }
      }
      if (title && (ambiguous.has(title) || title.startsWith('분류:'))) return raw;
      return title ? wikiReference(title, label.replace(/\\(.)/g, '$1')) : raw;
    }
  );
}

export function isReferenceTableLine(line: string) {
  const outside = line.replace(/\[\[[^\[\]]*\]\]|\{\{[^{}]*\}\}/g, '');
  return /(?<!\\)\|/.test(outside);
}

// A pipe inside a table link belongs to the label, not the next cell.
export function escapeTableReferences(source: string) {
  let fence = '';
  return source
    .split('\n')
    .map((line) => {
      const marker = line.match(/^\s*(`{3,}|~{3,})/)?.[1];
      if (marker) {
        if (!fence) fence = marker;
        else if (marker.startsWith(fence)) fence = '';
        return line;
      }
      if (fence || !line.includes('[[')) return line;
      if (!isReferenceTableLine(line)) return line;
      return line.replace(/`[^`]*`|\[\[[^\[\]]*\]\]/g, (token) =>
        token.startsWith('[[') ? token.replace(/(?<!\\)\|/g, '\\|') : token
      );
    })
    .join('\n');
}

export function normalizeReferences(source: string) {
  return source.replace(
    /```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]*`|\[\[([^\[\]\n]+)\]\]/g,
    (raw, token?: string) => {
      if (!token?.includes('|') || /^:?(wiki|missing|분류|category):/i.test(token)) return raw;
      const { title, label } = parseReference(token);
      return wikiReference(title, label);
    }
  );
}
