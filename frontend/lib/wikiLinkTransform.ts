import {
  normalizeReferences,
  escapeTableReferences,
  documentLink,
  parseReference,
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
      if (type === 'missing') {
        const title = raw;
        const label = alias ?? title;

        if (alias && alias !== title) {
          return wikiReference(title, label);
        }

        return `[[${title}]]`;
      }

      const id = Number(raw);
      const page = pageById.get(id);

      if (!page) {
        const label = alias ?? '존재하지 않는 문서';
        return `[[${label}]]`;
      }

      if ((counts.get(page.title) ?? 0) > 1 || page.title.startsWith('분류:'))
        return documentLink(page.title, alias || page.title, page.path);
      if (alias && alias !== page.title) {
        return wikiReference(page.title, alias);
      }

      return `[[${page.title}]]`;
    }
  );
  return normalizeReferences(result);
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
      const { title, label: alias } = parseReference(token);
      if (!title) return match;
      const page = pageByTitle.get(title);
      if (!page) {
        return alias === title ? `[[missing:${title}]]` : `[[missing:${title}|${alias}]]`;
      }
      if (alias && alias !== title) {
        return `[[wiki:${page.id}|${alias}]]`;
      }

      return `[[wiki:${page.id}]]`;
    }
  );
  return escapeTableReferences(result);
}
