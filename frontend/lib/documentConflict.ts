import { parentPath } from './organization';
import { slugify } from './parseMarkdown';
import { templateTitle } from './templateSyntax';

export type DocumentSummary = { updatedAt?: string; id: number; title: string; path: string };

function key(title: string) {
  const normalized = title.trim().normalize();
  return normalized.startsWith('틀:') ? templateTitle(normalized) : normalized;
}

export function findDocumentConflict(
  pages: DocumentSummary[],
  title: string,
  parent = '',
  excludeId?: number
) {
  const slug = slugify(title);
  const path = (parent ? parent + '/' + slug : slug).normalize();
  const name = key(title);
  return (
    pages.find((p) => p.id !== excludeId && p.path.normalize() === path) ??
    pages.find(
      (p) =>
        p.id !== excludeId &&
        (name.startsWith('틀:') || name.startsWith('분류:') || parentPath(p.path) === parent) &&
        key(p.title) === name
    )
  );
}
