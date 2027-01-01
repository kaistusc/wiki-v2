import type { DefaultTreeAdapterMap } from 'parse5';

import { escapeHtml } from './escapeHtml';

const openReference = /\[\[(?:파일|File|Image):[^\[\]]*$/i;

// linkify가 매개변수 속 주소를 <a>로 만들면 [[파일:…]]이 여러 노드로 갈라진다.
// 해석한 노드의 글자만 이어 붙인다. HTML 문자열을 고치면 속성 값이 태그 밖으로 나올 수 있다.
export function joinFileReferences(parent: DefaultTreeAdapterMap['parentNode']) {
  const nodes = parent.childNodes;
  for (let i = 0; i < nodes.length; i++) {
    const first = nodes[i];
    if (!('value' in first)) continue;
    let value = first.value;
    let end = i + 1;
    for (; openReference.test(value) && end < nodes.length; end++) {
      const node = nodes[end];
      if ('value' in node) value += node.value;
      else if (node.nodeName === 'a' && 'childNodes' in node) {
        if (!node.childNodes.every((child) => 'value' in child)) break;
        value += node.childNodes.map((child) => ('value' in child ? child.value : '')).join('');
      } else break;
    }
    if (value.includes(']]', first.value.length) && !openReference.test(value)) {
      first.value = value;
      nodes.splice(i + 1, end - i - 1);
    }
  }
}

const kinds = new Map(
  Object.entries({
    섬네일: 'thumb',
    thumb: 'thumb',
    thumbnail: 'thumb',
    프레임: 'frame',
    frame: 'frame',
    프레임없음: 'frameless',
    frameless: 'frameless',
  })
);
const positions = new Map(
  Object.entries({
    오른쪽: 'right',
    right: 'right',
    왼쪽: 'left',
    left: 'left',
    가운데: 'center',
    center: 'center',
    없음: 'none',
    none: 'none',
  })
);

// ponytail: 주소 끝의 괄호와 문장부호는 링크에서 뺀다. 괄호로 끝나는 주소는 잘린다.
const caption = (text: string) =>
  text
    .split(/(https?:\/\/[^\s<>"']*[^\s<>"'().,])/)
    .map((part, i) => {
      const safe = escapeHtml(part);
      return i % 2 ? '<a href="' + safe + '" rel="noopener noreferrer">' + safe + '</a>' : safe;
    })
    .join('');

export function wikiImage(
  file: { id: string; original_name: string; url: string },
  params: string[]
): string {
  let kind = '';
  let position = '';
  let width = 0;
  let height = 0;
  let alt = file.original_name;
  let text = '';
  for (const param of params.map((p) => p.trim())) {
    const size = param.match(/^(\d*)(?:x(\d+))?\s*(?:px|픽셀)$/);
    const altText = param.match(/^(?:대체글|alt)\s*=(.*)$/i);
    const word = param.toLowerCase();
    if (kinds.has(word)) kind = kinds.get(word)!;
    else if (positions.has(word)) position = positions.get(word)!;
    else if (size) {
      width = Number(size[1]);
      height = Number(size[2] || 0);
    } else if (altText) alt = altText[1];
    else if (
      param &&
      !/^(?:(?:링크|link|upright|class)\s*=|(?:위로|upright|테두리|border)$)/i.test(param)
    )
      text = param;
  }
  const framed = kind === 'thumb' || kind === 'frame';
  if ((kind === 'thumb' || kind === 'frameless') && width < 16 && height < 16) {
    width = 300;
    height = 0;
  }
  if (framed && !position) position = 'right';
  const names = ['wiki-image', framed && 'wiki-image-thumb', position && 'wiki-image-' + position]
    .filter(Boolean)
    .join(' ');
  return (
    '<span class="' +
    names +
    '"' +
    (width ? ' style="max-width:' + width + 'px"' : '') +
    '><a href="/files/' +
    file.id +
    '"><img loading="lazy"' +
    (height ? ' style="max-height:' + height + 'px"' : '') +
    ' src="' +
    escapeHtml(file.url) +
    '" alt="' +
    escapeHtml(alt) +
    '"></a>' +
    (framed && text ? '<span class="wiki-image-caption">' + caption(text) + '</span>' : '') +
    '</span>'
  );
}
