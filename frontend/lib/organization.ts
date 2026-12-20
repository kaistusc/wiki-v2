export type PageInfo = { id: number; title: string; path: string; tags?: string[] };
export type Organization = { categories: string[]; space: boolean };
const prefix = '분류:';
const spaceTag = '위키:대표문서';

export function categoryName(value: string) {
  return value
    .normalize()
    .replace(/^\s*(분류|category)\s*:/i, '')
    .replace(/[_\s]+/g, ' ')
    .trim();
}
export function validCategory(name: string) {
  return (
    !!name && name.length <= 60 && !/[\[\]<>|{}#\r\n]/.test(name) && /[\p{L}\p{N}]/u.test(name)
  );
}
export function categoryHref(name: string, pages: PageInfo[]) {
  const page = pages.find((p) => pageCategory(p.title) === name);
  if (page) return '/docs/' + page.path;
  return '/categories?name=' + encodeURIComponent(name);
}
export function pageCategory(title: string) {
  return title.startsWith(prefix) ? categoryName(title) : '';
}
export function parentPath(path: string) {
  return path.split('/').slice(0, -1).join('/');
}
export function ancestors(path: string, pages: PageInfo[]) {
  const byPath = new Map(pages.map((p) => [p.path, p]));
  const parts = path.split('/');
  return parts.slice(0, -1).map((_, i) => {
    const path = parts.slice(0, i + 1).join('/');
    return { path, page: byPath.get(path), label: byPath.get(path)?.title ?? parts[i] };
  });
}

// Wiki.js lowercases tags. Escape uppercase letters to keep names like KAIST intact.
export function organization(tags: string[] = []): Organization {
  return {
    space: tags.includes(spaceTag),
    categories: tags
      .filter((t) => t.startsWith(prefix))
      .map((t) =>
        categoryName(
          t.slice(prefix.length).replace(/~([a-z~])/g, (_, c: string) => c.toUpperCase())
        )
      )
      .filter(validCategory),
  };
}
export function pageTags(tags: string[], value?: Organization) {
  if (!value) return tags;
  const preserved = tags.filter((t) => !t.startsWith(prefix) && t !== spaceTag);
  const names = [...new Set(value.categories.map(categoryName))];
  if (names.some((n) => !validCategory(n))) throw new Error('분류 이름을 확인해 주세요.');
  return [
    ...preserved,
    ...names.map((n) => prefix + n.replace(/[A-Z~]/g, (c) => '~' + c.toLowerCase())),
    ...(value.space ? [spaceTag] : []),
  ];
}

export function extractCategories(body: string) {
  const names = new Set<string>();
  const content = body.replace(
    /```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]*`|\[\[(?:분류|Category):([^\[\]\n|]+?)(?:\\?\|[^\]\n]*)?\]\]/gi,
    (raw, name?: string) => {
      if (!name) return raw;
      const normalized = categoryName(name);
      if (!validCategory(normalized)) return raw;
      names.add(normalized);
      return '';
    }
  );
  return { content: names.size ? content.trim() : body, categories: [...names] };
}

export function categoryIndex(pages: PageInfo[]) {
  type Entry = { name: string; members: PageInfo[]; children: string[]; description?: PageInfo };
  const index = new Map<string, Entry>();
  function entry(name: string) {
    if (!index.has(name)) index.set(name, { name, members: [], children: [] });
    return index.get(name)!;
  }
  for (const p of pages) {
    const own = pageCategory(p.title);
    if (own) entry(own).description = p;
    for (const name of new Set(organization(p.tags).categories)) {
      if (own === name) continue;
      if (own) entry(name).children.push(own);
      else entry(name).members.push(p);
    }
  }
  return [...index.values()].sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true }));
}

// Prefer a direct child or sibling, then the closest common branch for a bare [[title]].
export function pagesByTitle(pages: PageInfo[], context: string) {
  const result = new Map<string, PageInfo>();
  const parts = context.split('/').filter(Boolean);
  function distance(path: string) {
    const other = path.split('/');
    let i = 0;
    while (i < parts.length && other[i] === parts[i]) i++;
    return parts.length + other.length - 2 * i;
  }
  for (const p of pages) {
    const prior = result.get(p.title);
    if (!prior || distance(p.path) < distance(prior.path)) result.set(p.title, p);
  }
  return result;
}

// A category cannot be placed under itself or any of its descendants.
export function categoryBranch(index: ReturnType<typeof categoryIndex>, root: string) {
  const children = new Map(index.map((item) => [item.name, item.children]));
  const below = new Set<string>();
  const pending = root ? [root] : [];
  while (pending.length) {
    const current = pending.pop()!;
    if (below.has(current)) continue;
    below.add(current);
    for (const child of children.get(current) ?? []) pending.push(child);
  }
  return below;
}

// Wiki.js rejects empty content, even when only category membership matters.
const blankCategory = '<!-- wiki:empty-category -->';
export function storedBody(title: string, body: string) {
  return pageCategory(title) && !body.trim() ? blankCategory : body;
}
export function visibleBody(title: string, body: string) {
  const name = pageCategory(title);
  return name &&
    [blankCategory, '본문을 작성해주세요!', name + ' 관련 문서를 모아 둔 분류입니다.'].includes(
      body.trim()
    )
    ? ''
    : body;
}

export function membershipChanges(before: PageInfo | undefined, after: PageInfo) {
  const names = (page?: PageInfo) =>
    new Set(!page || page.path.startsWith('__trash__/') ? [] : organization(page.tags).categories);
  const old = names(before);
  const next = names(after);
  const added = [...next].filter((name) => !old.has(name));
  const removed = [...old].filter((name) => !next.has(name));
  const label = pageCategory(after.title) ? '상위 분류' : '분류';
  const summary = [
    added.length && label + ' 추가 · ' + added.join(', '),
    removed.length && label + ' 제거 · ' + removed.join(', '),
  ]
    .filter(Boolean)
    .join(' / ');
  const member = (title: string, action: string) =>
    pageCategory(title)
      ? '하위 분류 ' + action + ' · ' + pageCategory(title)
      : '문서 ' + action + ' · ' + title;
  const events = added.map((name) => ({ name, message: member(after.title, '추가') }));
  if (before) {
    for (const name of removed) events.push({ name, message: member(before.title, '제거') });
    if (before.title !== after.title) {
      for (const name of next) {
        if (old.has(name))
          events.push({ name, message: '이름 변경 · ' + before.title + ' → ' + after.title });
      }
    }
  }
  return { summary, events };
}
