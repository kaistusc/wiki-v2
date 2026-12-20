import { categoryIndex, categoryHref, parentPath, type PageInfo } from './organization';

export type TreeItem = { key: string; label: string; href: string; children: string[] };
const compare = (a: string, b: string) => a.localeCompare(b, 'ko', { numeric: true });

export function pageItems(pages: PageInfo[]): TreeItem[] {
  const items = pages
    .map(({ path, title }) => ({
      key: path,
      label: title,
      href: '/docs/' + path,
      children: [] as string[],
    }))
    .sort((a, b) => compare(a.label, b.label));
  const index = new Map(items.map((item) => [item.key, item]));
  for (const item of items) {
    let parent = parentPath(item.key);
    while (parent && !index.has(parent)) parent = parentPath(parent);
    index.get(parent)?.children.push(item.key);
  }
  return items;
}

export function categoryItems(groups: ReturnType<typeof categoryIndex>): TreeItem[] {
  return groups.map(({ name, description, children }) => ({
    key: name,
    label: name,
    href: description ? '/docs/' + description.path : categoryHref(name, []),
    children: [...new Set(children)].sort(compare),
  }));
}

export function treeRoots(items: TreeItem[]) {
  const nested = new Set(items.flatMap((item) => item.children));
  const roots = items.filter((item) => !nested.has(item.key));
  // Imported categories can form an isolated cycle with no natural root.
  const index = new Map(items.map((item) => [item.key, item]));
  const seen = new Set<string>();
  function visit(root: TreeItem) {
    const pending = [root.key];
    while (pending.length) {
      const key = pending.pop()!;
      if (seen.has(key)) continue;
      seen.add(key);
      pending.push(...(index.get(key)?.children ?? []));
    }
  }
  roots.forEach(visit);
  for (const item of items)
    if (!seen.has(item.key)) {
      roots.push(item);
      visit(item);
    }
  return roots;
}
