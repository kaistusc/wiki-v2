import { missingDocumentTitle, parseReference } from './documentLink';
import { renderMergedTables } from './tableMerge';
import type { TemplatePage } from './templateSyntax';

const previewableFile =
  /\.(pdf|jpe?g|png|gif|webp|avif|bmp|ico|txt|json|mp3|wav|ogg|m4a|mp4|webm|m4v)$/i;

function expandReferences(container: HTMLElement) {
  const doc = container.ownerDocument;
  if (!doc) return;
  container.normalize();
  const walker = doc.createTreeWalker(container, 4);
  const nodes: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (
      node.nodeValue?.includes('[[') &&
      !node.parentElement?.closest('a, code, pre, script, style, textarea')
    )
      nodes.push(node as Text);
  }
  for (const node of nodes) {
    const fragment = doc.createDocumentFragment();
    let offset = 0;
    for (const match of node.data.matchAll(/\[\[([^\[\]\n]+)\]\]/g)) {
      const { title, label } = parseReference(match[1]);
      if (!title) continue;
      fragment.append(node.data.slice(offset, match.index));
      const link = doc.createElement('a');
      link.setAttribute('href', '/write?title=' + encodeURIComponent(title));
      link.textContent = label;
      fragment.append(link);
      offset = match.index + match[0].length;
    }
    if (offset) {
      fragment.append(node.data.slice(offset));
      node.replaceWith(fragment);
    }
  }
}

export function configureLinks(container: HTMLElement, pages: TemplatePage[] = []) {
  if (container.ownerDocument) renderMergedTables(container);
  expandReferences(container);
  let paths: Map<string, string> | undefined;
  for (const link of container.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    const href = link.getAttribute('href')?.trim();
    const title = href && missingDocumentTitle(href);
    if (href?.startsWith('/docs/') && !link.closest?.('.wiki-template-actions')) {
      link.style.color = '#0645ad';
      link.style.textDecoration = 'none';
      link.removeAttribute('target');
      continue;
    }
    if (title) {
      paths ??= new Map(pages.map((p) => [p.title.trim().normalize('NFC'), p.path]));
      const path = paths.get(title.trim().normalize('NFC'));
      if (path)
        link.setAttribute('href', '/docs/' + path.split('/').map(encodeURIComponent).join('/'));
      link.style.textDecoration = 'none';
      link.style.color = path ? '#0645ad' : '#ba0000';
      link.removeAttribute('target');
      continue;
    }
    const upload = link.origin === window.location.origin && link.pathname.startsWith('/uploads/');
    const pdf = /^https?:$/.test(link.protocol) && /\.pdf$/i.test(link.pathname);
    if (!href || href.startsWith('#') || (!upload && !pdf)) {
      link.removeAttribute('target');
      continue;
    }

    link.target = '_blank';
    link.relList.remove('opener');
    link.relList.add('noopener', 'noreferrer');

    if (upload) {
      link.classList.add('wiki-attachment');
      const paragraph = link.closest('p');
      if (
        /\.pdf$/i.test(link.pathname) &&
        /^원본\s*PDF\s*:/i.test(paragraph?.textContent?.trim() ?? '')
      ) {
        paragraph?.classList.add('wiki-pdf-source');
      }
      if (previewableFile.test(link.pathname)) {
        link.removeAttribute('download');
      } else {
        link.download = link.textContent?.trim() || '';
      }
    }
  }
}
