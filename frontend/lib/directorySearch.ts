export type DirectoryQuery = {
  q?: string;
  phrase?: string;
  without?: string;
  title?: string;
  category?: string;
};
const normalize = (s = '') => s.normalize().toLowerCase().replace(/\s+/g, ' ').trim();
const words = (s?: string) => normalize(s).split(/[ ,]+/).filter(Boolean);

export function directoryMatcher(query: DirectoryQuery) {
  const all = words(query.q);
  const phrase = normalize(query.phrase);
  const exclude = words(query.without);
  const title = normalize(query.title);
  return (name: string, path = '', body = '') => {
    if (!normalize(name).includes(title)) return false;
    const fields = [name, path, body].map(normalize);
    const includes = (term: string) => fields.some((field) => field.includes(term));
    return all.every(includes) && includes(phrase) && !exclude.some(includes);
  };
}
