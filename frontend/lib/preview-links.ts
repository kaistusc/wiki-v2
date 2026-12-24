import { categoryIndex, categoryName, type PageInfo } from '@/lib/organization';
import { pool } from '@/lib/db';
import { parseFragment, serialize, type DefaultTreeAdapterMap } from 'parse5';
import { escapeHtml } from '@/lib/escapeHtml';

const key = (name: string) => name.trim().replaceAll('_', ' ').normalize();
export async function previewLinks(html: string, title: string, pages: PageInfo[]) {
  if (html.includes('{{#categorytree:')) {
    const groups = new Map(categoryIndex(pages).map((g) => [g.name, g]));
    html = html.replace(
      /\{\{#categorytree:([^|{}<>]+)([^{}<>]*)\}\}/gi,
      (_, root: string, options: string) => {
        const seen = new Set<string>();
        function branch(name: string, depth: number): string {
          const url = '/categories?name=' + encodeURIComponent(name);
          const link = '<a href="' + url + '">' + escapeHtml(name) + '</a>';
          const group = groups.get(name);
          if (!group || seen.has(name) || depth > 4) return link;
          seen.add(name);
          const items = group.children.map((c) => branch(c, depth + 1));
          if (!options.includes('mode=categories')) {
            for (const m of group.members)
              items.push(
                '<a href="/docs/' +
                  m.path.split('/').map(encodeURIComponent).join('/') +
                  '">' +
                  escapeHtml(m.title) +
                  '</a>'
              );
          }
          if (!items.length) return link;
          return (
            (depth === 0 && options.includes('hideroot') ? '' : link) +
            '<ul>' +
            items.map((i) => '<li>' + i + '</li>').join('') +
            '</ul>'
          );
        }
        return branch(categoryName(root), 0);
      }
    );
  }
  if (!title.startsWith('파일:') && !/\[\[(파일|File|Image):/i.test(html)) return html;
  const { rows } = await pool.query(
    "SELECT id,original_name,url,mime_type FROM uploads WHERE url LIKE '/uploads/mw/%'"
  );
  const files = new Map(rows.map((row) => [key(row.original_name), row]));
  const matchFile = files.get(key(title.slice(3)));
  const header =
    title.startsWith('파일:') && matchFile
      ? '<p><a href="/files/' + matchFile.id + '">파일 정보 및 다운로드</a></p>'
      : '';
  const doc = parseFragment(html);
  function visit(parent: DefaultTreeAdapterMap['parentNode']) {
    parent.childNodes = parent.childNodes.flatMap((node): DefaultTreeAdapterMap['childNode'][] => {
      if (
        'tagName' in node &&
        !['pre', 'a', 'code', 'script', 'style', 'textarea'].includes(node.tagName)
      )
        visit(node);
      if (node.nodeName !== '#text' || !('value' in node)) return [node];
      const parts: DefaultTreeAdapterMap['childNode'][] = [];
      let start = 0;
      for (const m of node.value.matchAll(/\[\[(?:파일|File|Image):([^\]|]+)(?:\|[^\]]*)?\]\]/gi)) {
        const file = files.get(key(m[1]));
        if (!file) continue;
        const label = escapeHtml(file.original_name);
        const content = /^image\/(jpeg|gif|png|webp)$/.test(file.mime_type)
          ? '<img loading="lazy" style="max-width:100%" src="' +
            escapeHtml(file.url) +
            '" alt="' +
            label +
            '">'
          : label;
        const link = parseFragment('<a href="/files/' + file.id + '">' + content + '</a>')
          .childNodes[0];
        link.parentNode = parent;
        parts.push({ ...node, value: node.value.slice(start, m.index) }, link);
        start = m.index + m[0].length;
      }
      parts.push({ ...node, value: node.value.slice(start) });
      return parts;
    });
  }
  visit(doc);
  return header + serialize(doc);
}
