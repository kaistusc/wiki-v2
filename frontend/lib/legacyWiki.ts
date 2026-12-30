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
  const parts = matches[0].path.split('/');
  if (parts[0] === '__trash__' || parts.some((p) => !p || p === '.' || p === '..')) return null;
  return '/docs/' + parts.map(encodeURIComponent).join('/');
}
