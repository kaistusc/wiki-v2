import { parseFragment, serialize, type DefaultTreeAdapterMap } from 'parse5';

export function documentLayout(html: string) {
  if (!html.includes('vt-side')) return { body: html, side: '' };
  const body = parseFragment(html);
  const side = parseFragment('');
  const leading = body.childNodes.find((node) => !isBlank(node));
  body.childNodes = body.childNodes.filter((node) => {
    if (!('attrs' in node)) return true;
    const classes = node.attrs.find((a) => a.name === 'class')?.value.split(/\s+/);
    if (!classes?.includes('vt-frame') || !classes.includes('vt-side')) return true;
    side.childNodes.push(node);
    node.parentNode = side;
    return false;
  });
  // A line break after a standalone template can survive paragraph unwrapping.
  // Drop only the leading gap left by a right-hand template.
  if (leading && side.childNodes[0] === leading) {
    const first = body.childNodes.findIndex((node) => !isBlank(node));
    body.childNodes = first < 0 ? [] : body.childNodes.slice(first);
    const paragraph = body.childNodes[0];
    if (paragraph && 'value' in paragraph) paragraph.value = paragraph.value.trimStart();
    if (paragraph && 'tagName' in paragraph && paragraph.tagName === 'p') {
      const start = paragraph.childNodes.findIndex((node) => !isBlank(node));
      if (start > 0) paragraph.childNodes = paragraph.childNodes.slice(start);
    }
  }
  return { body: serialize(body), side: serialize(side) };
}

function isBlank(node: DefaultTreeAdapterMap['childNode']): boolean {
  if (node.nodeName === '#text' && 'value' in node) return !node.value.trim();
  if (!('tagName' in node)) return node.nodeName === '#comment';
  if (node.attrs.some((attr) => attr.name === 'id')) return false;
  return node.tagName === 'br' || (node.tagName === 'p' && node.childNodes.every(isBlank));
}
