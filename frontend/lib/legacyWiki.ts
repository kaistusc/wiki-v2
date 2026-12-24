export function legacyWikiPath(title: string, pages: { title: string; path: string }[]) {
  const normalized = title.replaceAll('_', ' ').trim().normalize();
  const matches = pages.filter((p) => p.title.normalize() === normalized);
  if (matches.length !== 1) return null;
  const parts = matches[0].path.split('/');
  if (parts[0] === '__trash__' || parts.some((p) => !p || p === '.' || p === '..')) return null;
  return '/docs/' + parts.map(encodeURIComponent).join('/');
}
