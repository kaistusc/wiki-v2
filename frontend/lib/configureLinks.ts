import { findTitle, missingDocumentTitle, parseReference } from './documentLink';
import { specialPath } from './legacyWiki';
import { renderMergedTables } from './tableMerge';
import type { TemplatePage } from './templateSyntax';

const previewableFile =
  /\.(pdf|jpe?g|png|gif|webp|avif|bmp|ico|txt|json|mp3|wav|ogg|m4a|mp4|webm|m4v)$/i;

// An empty href marks category membership, which readers do not see.
export function referenceLink(token: string, paths: Map<string, string>) {
  const { title, label } = parseReference(token, paths);
  if (!title) return null;
  if (!title.startsWith('분류:'))
    return { href: '/write?title=' + encodeURIComponent(title), label };
  const visible = token.trim().startsWith(':');
  return { href: visible ? '/categories?name=' + encodeURIComponent(title.slice(3)) : '', label };
}

function expandReferences(container: HTMLElement, paths: Map<string, string>) {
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
      const reference = referenceLink(match[1], paths);
      if (!reference) continue;
      fragment.append(node.data.slice(offset, match.index));
      offset = match.index + match[0].length;
      if (!reference.href) continue;
      const link = doc.createElement('a');
      link.setAttribute('href', reference.href);
      link.textContent = reference.label;
      fragment.append(link);
    }
    if (offset) {
      fragment.append(node.data.slice(offset));
      node.replaceWith(fragment);
    }
  }
}

export function configureLinks(container: HTMLElement, pages: TemplatePage[] = []) {
  if (container.ownerDocument) renderMergedTables(container);
  const paths = new Map(pages.map((p) => [p.title.trim().normalize('NFC'), p.path]));
  expandReferences(container, paths);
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
      const { page: path, hash } = findTitle(title, paths);
      const target = path
        ? '/docs/' +
          path.split('/').map(encodeURIComponent).join('/') +
          (hash && '#' + encodeURIComponent(hash))
        : specialPath(title);
      if (target) link.setAttribute('href', target);
      link.style.textDecoration = 'none';
      link.style.color = target ? '#0645ad' : '#ba0000';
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
