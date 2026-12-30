import type { TemplatePage } from './templateSyntax';

export function documentLink(title: string, label: string, path?: string, hash = '') {
  const text = (label.trim() || title).replace(/[\\[\]*_`<>~]/g, '\\$&');
  const href = path
    ? '/docs/' +
      path.split('/').map(encodeURIComponent).join('/') +
      (hash && '#' + encodeURIComponent(hash))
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

// Namespace names of the old wiki and their aliases (siprop=namespacealiases).
const namespaces = new Map(
  Object.entries({
    학부총학생회: 'official 오피셜 학부총 학부총학생회',
    파일: 'file image 그림 파일 media 미디어',
    틀: 'template 틀',
    분류: 'category 분류',
    도움말: 'help 도움말',
    프로젝트: 'project 프로젝트',
    사용자: 'user 사용자',
    모듈: 'module 모듈',
    특수: 'special 특 특수기능 특수',
  }).flatMap(([name, aliases]) => aliases.split(' ').map((alias) => [alias, name] as const))
);

function namespaceOf(title: string) {
  const [prefix = '', name = ''] = /^:?\s*([^:#|]+?)\s*:\s*/.exec(title) ?? [];
  const namespace = namespaces.get(name.toLowerCase());
  return { namespace, length: namespace ? prefix.length : 0 };
}

function namespaced(text: string) {
  const title = text.trim().normalize('NFC');
  const { namespace, length } = namespaceOf(title);
  return namespace ? namespace + ':' + title.slice(length) : title.replace(/^:\s*/, '');
}

type Titles<T = unknown> = { get(title: string): T | undefined };

export function wikiTitle(text: string) {
  return namespaced(text.replace(/[_\s]+/g, ' '));
}

// A title may contain # itself, so the longest name is tried first.
function sectionSplits(raw: string) {
  const splits = [{ name: raw, hash: '' }];
  // Titles hold at most 255 characters. Splitting a huge reference at every # would exhaust memory.
  if (raw.length > 1000) return splits;
  for (let at = raw.lastIndexOf('#'); at > 0; at = raw.lastIndexOf('#', at - 1)) {
    const hash = raw
      .slice(at + 1)
      .replace(/[_\s]+/g, ' ')
      .trim();
    if (hash) splits.push({ name: raw.slice(0, at).trim(), hash });
  }
  return splits;
}

export function findTitle<T>(text: string, pages: Titles<T>) {
  for (const { name, hash } of sectionSplits(text.trim().normalize('NFC'))) {
    const page = pages.get(name) ?? pages.get(wikiTitle(name));
    if (page !== undefined) return { page, hash };
  }
  return { page: undefined, hash: '' };
}

// Files and category membership keep their own markup; they are not document links.
export const specialReference = /^\s*:?\s*(?:분류|category|파일|그림|file|image|미디어|media)\s*:/i;

export function wikiReference(title: string, label = '', titles?: Titles) {
  const name = title.trim();
  const alias = label.trim() || name;
  if (specialReference.test(name)) return '[[:' + name + (alias === name ? '' : '|' + alias) + ']]';
  const short = alias === name ? name : name + ':' + alias;
  const parsed = parseReference(short, titles);
  const same = parsed.title === name && parsed.label === alias;
  return '[[' + (same ? short : name + '|' + alias) + ']]';
}

// With titles, an existing document whose name contains a colon wins over [[title:label]].
export function parseReference(token: string, titles?: Titles) {
  const raw = token.trim().replaceAll('\\|', '|');
  let split = raw.indexOf('|');
  const whole =
    split < 0 && titles && !raw.includes('#') && findTitle(raw, titles).page !== undefined;
  if (split < 0 && !whole) split = raw.indexOf(':', namespaceOf(raw).length);
  const target = (split < 0 ? raw : raw.slice(0, split)).trim().normalize('NFC');
  const known = titles && sectionSplits(target).some(({ name }) => titles.get(name) !== undefined);
  return {
    title: known ? target : namespaced(target),
    label: (split < 0 ? '' : raw.slice(split + 1).trim()) || target.replace(/^:\s*/, ''),
  };
}

export function isDocumentItem(item: string) {
  return (
    /^\[\[[^\[\]\n]+\]\]$/.test(item) ||
    /^\[(?:\\.|[^\]\\])*\]\(\/(?:docs\/|write\?title=)[^\s()]+\)$/.test(item)
  );
}

export function shortDocumentLinks(source: string, pages: TemplatePage[]) {
  let titles: Map<string, string> | undefined;
  const seen = new Map<string, TemplatePage>();
  const ambiguous = new Set<string>();
  for (const p of pages) {
    if (seen.has(p.title)) ambiguous.add(p.title);
    seen.set(p.title, p);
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
      return title ? wikiReference(title, label.replace(/\\(.)/g, '$1'), seen) : raw;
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

export function normalizeReferences(source: string, titles?: Titles) {
  const result = source.replace(
    /```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]*`|\[\[([^\[\]\n]+)\]\]/g,
    (raw, token?: string) => {
      if (!token?.includes('|') || /^(wiki|missing):/i.test(token) || specialReference.test(token))
        return raw;
      const { title, label } = parseReference(token, titles);
      return wikiReference(title, label, titles);
    }
  );
  return escapeTableReferences(result);
}
