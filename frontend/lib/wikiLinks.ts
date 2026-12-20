import { parseFragment, serialize, type DefaultTreeAdapterMap } from 'parse5';

import { escapeHtml } from './escapeHtml';

export function renderWikiLinks(
  html: string,
  pageById: Map<number, { title: string; path: string }>,
  pageByTitle: Map<string, { title: string; path: string }>
) {
  if (!/\[\[(wiki|missing):/.test(html)) return html;
  const doc = parseFragment(html);
  function visit(parent: DefaultTreeAdapterMap['parentNode']) {
    parent.childNodes = parent.childNodes.flatMap((node): DefaultTreeAdapterMap['childNode'][] => {
      if (
        'tagName' in node &&
        !['a', 'code', 'pre', 'textarea', 'style', 'script'].includes(node.tagName)
      )
        visit(node);
      if (node.nodeName !== '#text' || !('value' in node) || !node.value.includes('[['))
        return [node];
      const parts: DefaultTreeAdapterMap['childNode'][] = [];
      let offset = 0;
      for (const match of node.value.matchAll(
        /\[\[(wiki|missing):([^\]|]+?)(?:\\?\|([^\]]+))?\]\]/g
      )) {
        const [, type, raw, alias] = match;
        const page = type === 'wiki' ? pageById.get(Number(raw)) : pageByTitle.get(raw.trim());
        const label = alias || page?.title || raw;
        const href = page
          ? '/docs/' + page.path.split('/').map(encodeURIComponent).join('/')
          : '/write?title=' + encodeURIComponent(type === 'wiki' ? label : raw.trim());
        const a = parseFragment(
          '<a href="' +
            escapeHtml(href) +
            '" style="color:' +
            (page ? '#0645ad' : '#ba0000') +
            ';text-decoration:none">' +
            escapeHtml(label) +
            '</a>'
        ).childNodes[0];
        a.parentNode = parent;
        parts.push({ ...node, value: node.value.slice(offset, match.index) }, a);
        offset = match.index + match[0].length;
      }
      parts.push({ ...node, value: node.value.slice(offset) });
      return parts;
    });
  }
  visit(doc);
  return serialize(doc);
}
