import { wikiTitle } from './documentLink';

const specials = new Map([
  ['최근바뀜', '/recent'],
  ['모든문서', '/docs/allpages'],
  ['필요한문서', '/docs/wanted'],
  ['분류', '/categories'],
  ['파일', '/files'],
  ['검색', '/search'],
  ['특수문서', '/special'],
]);

export function specialPath(title: string) {
  const name = wikiTitle(title);
  return name.startsWith('특수:') ? (specials.get(name.slice(3)) ?? null) : null;
}

export function legacyWikiPath(title: string, pages: { title: string; path: string }[]) {
  const special = specialPath(title);
  if (special) return special;
  const key = wikiTitle(title).toLowerCase();
  const matches = pages.filter((p) => wikiTitle(p.title).toLowerCase() === key);
  if (matches.length !== 1) return null;
  return documentPath(matches[0].path);
}

export function documentPath(path: string) {
  const parts = path.split('/');
  if (parts[0] === '__trash__' || parts.some((p) => !p || p === '.' || p === '..')) return null;
  return '/docs/' + parts.map(encodeURIComponent).join('/');
}

export type LegacyTarget =
  | { kind: 'home' }
  | { kind: 'title'; title: string; mode?: 'edit' | 'history' }
  | { kind: 'page'; id: number; mode?: 'edit' | 'history' }
  | { kind: 'revision'; id: number }
  | { kind: 'search'; query: string };

// path follows /wiki/ and is empty for /w/index.php. IDs win over titles, as in MediaWiki.
export function legacyTarget(path: string, query: URLSearchParams): LegacyTarget | null {
  function id(name: string) {
    const value = query.get(name) ?? '';
    return /^[1-9]\d{0,9}$/.test(value) && Number(value) <= 2147483647 ? Number(value) : null;
  }
  const prefix = /^(edit|history)\/(?=.)/.exec(path);
  const title = (prefix ? path.slice(prefix[0].length) : path || (query.get('title') ?? '')).trim();
  const action = prefix?.[1] ?? query.get('action');
  const mode = action === 'edit' || action === 'history' ? { mode: action as typeof action } : {};
  const revision = id('oldid');
  if (revision) return { kind: 'revision', id: revision };
  const page = id('curid');
  if (page) return { kind: 'page', id: page, ...mode };
  const search = query.get('search')?.trim();
  if (search && (!title || specialPath(title) === '/search'))
    return { kind: 'search', query: search };
  if (!title) return query.size ? null : { kind: 'home' };
  if (!('mode' in mode) && wikiTitle(title) === '프로젝트:대문') return { kind: 'home' };
  return { kind: 'title', title, ...mode };
}

// Archive names include the replacement timestamp, not the upload date.
export function legacyArchiveName(parts: string[]) {
  const path = parts[0] === 'thumb' ? parts.slice(1, -1) : parts;
  if (path.length !== 4 || path[0] !== 'archive') return null;
  const name = legacyFileName(path.slice(1));
  return name && /^\d{14}![^/\\]+$/.test(name) ? name.normalize() : null;
}

export function legacyFileName(parts: string[]) {
  const [first, second, name, ...rest] = parts[0] === 'thumb' ? parts.slice(1, -1) : parts;
  const hashed = /^[0-9a-f]$/.test(first ?? '') && /^[0-9a-f]{2}$/.test(second ?? '');
  return hashed && name && !name.includes('\0') && !rest.length ? name : null;
}
