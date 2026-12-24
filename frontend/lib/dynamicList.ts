import {
  categoryName,
  organization,
  pageCategory,
  parentPath,
  type PageInfo,
} from './organization';
import { escapeHtml } from './escapeHtml';

export const systemLists = ['틀:문서목록', '틀:분류목록', '틀:하위문서', '틀:최근바뀜'];
export function dynamicList(
  title: string,
  args: Map<string, string>,
  pages: (Pick<PageInfo, 'title' | 'path' | 'tags'> & { updatedAt?: string })[],
  context: string
) {
  if (!systemLists.includes(title)) return;
  const category = categoryName(args.get('분류') ?? args.get('1') ?? '');
  const count = Math.min(100, Math.max(1, Number.parseInt(args.get('개수') || '10') || 10));
  const items = pages.filter(
    (p) =>
      p.path !== context &&
      !pageCategory(p.title) &&
      !p.title.startsWith('틀:') &&
      (title !== '틀:하위문서' || parentPath(p.path) === context) &&
      (category ? organization(p.tags).categories.includes(category) : title !== '틀:분류목록')
  );
  items.sort((a, b) =>
    args.get('정렬') === '이름순'
      ? a.title.localeCompare(b.title, 'ko')
      : (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')
  );
  return items.length
    ? '<ul class="wiki-category-list">' +
        items
          .slice(0, count)
          .map(
            (p) =>
              '<li><a href="/docs/' +
              escapeHtml(p.path.split('/').map(encodeURIComponent).join('/')) +
              '">' +
              escapeHtml(p.title) +
              '</a></li>'
          )
          .join('') +
        '</ul>'
    : '<span>표시할 문서가 없습니다.</span>';
}
