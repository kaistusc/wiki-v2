import {
  normalizeReferences,
  escapeTableReferences,
  documentLink,
  findTitle,
  parseReference,
  specialReference,
  wikiReference,
} from './documentLink';
export type PageInfo = {
  id: number;
  title: string;
};

export type PageById = Map<number, { title: string; path: string }>;

export type PageByTitle = Map<string, { id: number }>;

export function storageToEditor(markdown: string, pageById: PageById) {
  const counts = new Map<string, number>();
  for (const p of pageById.values()) counts.set(p.title, (counts.get(p.title) ?? 0) + 1);
  const result = markdown.replace(
    /\[\[(wiki|missing):([^\]|]+?)(?:\\?\|([^\]]+))?\]\]/g,
    (_, type, raw, alias) => {
      if (type === 'missing') return wikiReference(raw, alias, counts);

      const [id, ...rest] = raw.split('#');
      const hash = rest.join('#');
      const page = pageById.get(Number(id));

      if (!page) {
        const label = alias ?? '존재하지 않는 문서';
        return `[[${label}]]`;
      }

      if ((counts.get(page.title) ?? 0) > 1 || page.title.startsWith('분류:'))
        return documentLink(page.title, alias || page.title, page.path, hash);
      return wikiReference(page.title + (hash && '#' + hash), alias, counts);
    }
  );
  return normalizeReferences(result, counts);
}

export function editorToStorage(markdown: string, pageByTitle: PageByTitle) {
  const result = markdown.replace(
    /```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]*`|\[\[([^\[\]\n]+)\]\]/g,
    (match, token?: string) => {
      if (!token || /^(분류|category):/i.test(token)) return match;
      if (/^:(분류|category):/i.test(token)) {
        const [name, label] = token.slice(1).split('|');
        return (
          '[' +
          (label || name) +
          '](/categories?name=' +
          encodeURIComponent(name.slice(name.indexOf(':') + 1)) +
          ')'
        );
      }
      if (specialReference.test(token)) return match;
      const { title, label: alias } = parseReference(token, pageByTitle);
      if (!title) return match;
      const { page, hash } = findTitle(title, pageByTitle);
      if (!page) {
        return alias === title ? `[[missing:${title}]]` : `[[missing:${title}|${alias}]]`;
      }
      const target = page.id + (hash && '#' + hash);
      if (alias && alias !== title) {
        return `[[wiki:${target}|${alias}]]`;
      }

      return `[[wiki:${target}]]`;
    }
  );
  return escapeTableReferences(result);
}
