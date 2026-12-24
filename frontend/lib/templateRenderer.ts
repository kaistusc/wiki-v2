import { parseFragment, serialize, type DefaultTreeAdapterMap } from 'parse5';

import { dynamicList } from './dynamicList';
import { parseNavbox } from './navbox';
import { withTemplateActions } from './templateActions';
import { templateCalls, templateTitle, type TemplatePage } from './templateSyntax';
import { readDesign, readValues, renderDesign } from './visualTemplate';
type Parent = DefaultTreeAdapterMap['parentNode'];
type Node = DefaultTreeAdapterMap['childNode'];

export async function injectTemplates(
  html: string,
  pages: TemplatePage[],
  load: (path: string) => Promise<{ render: string; content?: string } | null>,
  actions?: (title: string, path: string, visual: boolean) => Promise<string>,
  context = ''
) {
  if (!html || !/\{\{|\(\*/.test(html)) return html || '';
  const paths = new Map(
    pages.filter((p) => p.title.startsWith('틀:')).map((p) => [templateTitle(p.title), p.path])
  );
  const cache = new Map<string, ReturnType<typeof load>>();
  let remaining = 200;

  // Work on text nodes only. Arguments cannot change HTML attributes or create tags.
  async function expand(
    parent: Parent,
    stack: string[],
    call?: ReturnType<typeof templateCalls>[number]
  ) {
    const children: Node[] = [];
    for (const node of parent.childNodes) {
      if (
        'tagName' in node &&
        !['pre', 'code', 'script', 'style', 'textarea', 'a'].includes(node.tagName)
      ) {
        await expand(node, stack, call);
        if (
          node.tagName === 'p' &&
          node.childNodes.some(
            (c) =>
              'tagName' in c &&
              ['p', 'div', 'table', 'ul', 'ol', 'section', 'blockquote'].includes(c.tagName)
          )
        ) {
          children.push(...node.childNodes);
          continue;
        }
      }
      if (node.nodeName !== '#text' || !('value' in node)) {
        children.push(node);
        continue;
      }
      const substitute = (value: string) =>
        value.replace(
          /\{\{\{([^{}|]+)(?:\|([^{}]*))?\}\}\}/g,
          (raw, key: string, fallback?: string) =>
            call?.args.get(key.trim()) ?? fallback ?? (call?.legacy ? '' : raw)
        );
      const text = node.value;
      let cursor = 0;
      for (const match of templateCalls(text)) {
        const start = text.indexOf(match.raw, cursor);
        children.push({ ...node, value: substitute(text.slice(cursor, start)) });
        cursor = start + match.raw.length;
        const path = paths.get(match.title);
        if (!path) {
          const list = dynamicList(match.title, match.args, pages, context);
          if (list) {
            children.push(...parseFragment(list).childNodes);
            continue;
          }
        }
        if (!path) {
          const link = parseFragment('<a class="wiki-missing-template"></a>').childNodes[0];
          if ('attrs' in link) {
            link.attrs.push({
              name: 'href',
              value: '/templates/new?title=' + encodeURIComponent(match.title),
            });
            link.childNodes.push({ ...node, parentNode: link, value: match.title });
          }
          children.push(link);
          continue;
        }
        if (stack.includes(path) || stack.length >= 10 || --remaining < 0) {
          children.push({ ...node, value: '[틀 호출 제한: ' + match.title + ']' });
          continue;
        }
        if (!cache.has(path)) cache.set(path, load(path));
        const page = await cache.get(path);
        if (!page) {
          children.push({ ...node, value: match.raw });
          continue;
        }
        const visual = readDesign(page.content);
        const design = visual ?? parseNavbox(page.content, pages).design;
        const fragment = parseFragment(
          design ? renderDesign(design, readValues(match.args), 'call' + remaining) : page.render
        );
        await expand(fragment, [...stack, path], design ? undefined : match);
        const first = fragment.childNodes[0];
        const inline =
          first &&
          'tagName' in first &&
          first.tagName === 'p' &&
          fragment.childNodes.slice(1).every((n) => 'value' in n && !n.value.trim());
        if (actions) {
          const controls = await actions(match.title, path, !!visual);
          const body = serialize(inline ? first : fragment);
          const decorated = design ? withTemplateActions(body, controls) : body + controls;
          children.push(...parseFragment(decorated).childNodes);
        } else children.push(...(inline ? first.childNodes : fragment.childNodes));
      }
      if (cursor < text.length) children.push({ ...node, value: substitute(text.slice(cursor)) });
    }
    for (const child of children) child.parentNode = parent;
    parent.childNodes = children;
  }

  const doc = parseFragment(html);
  await expand(doc, []);
  return serialize(doc);
}
