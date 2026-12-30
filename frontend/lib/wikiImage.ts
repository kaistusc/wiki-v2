import { escapeHtml } from './escapeHtml';

// linkify가 매개변수 속 주소를 <a>로 만들면 [[파일:…]]이 여러 글자 노드로 갈라진다.
export const joinFileReferences = (html: string) =>
  html.replace(/\[\[(?:파일|File|Image):(?:[^\[\]<]|<a [^<>]*>[^<]*<\/a>)*\]\]/gi, (s) =>
    s.replace(/<\/?a\b[^>]*>/g, '')
  );

const kinds: Record<string, string> = {
  섬네일: 'thumb',
  thumb: 'thumb',
  thumbnail: 'thumb',
  프레임: 'frame',
  frame: 'frame',
  프레임없음: 'frameless',
  frameless: 'frameless',
};
const positions: Record<string, string> = {
  오른쪽: 'right',
  right: 'right',
  왼쪽: 'left',
  left: 'left',
  가운데: 'center',
  center: 'center',
  없음: 'none',
  none: 'none',
};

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
    if (kinds[param.toLowerCase()]) kind = kinds[param.toLowerCase()];
    else if (positions[param.toLowerCase()]) position = positions[param.toLowerCase()];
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
