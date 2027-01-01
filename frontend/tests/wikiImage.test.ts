import assert from 'node:assert/strict';
import test from 'node:test';

import { parseFragment, serialize, type DefaultTreeAdapterMap } from 'parse5';

import { joinFileReferences, wikiImage } from '../lib/wikiImage';

const file = { id: 'f1', original_name: '배지.jpg', url: '/uploads/mw/a.jpg' };

test('크기 없는 섬네일은 오른쪽 300px이다', () => {
  const html = wikiImage(file, ['섬네일']);
  assert.match(
    html,
    /class="wiki-image wiki-image-thumb wiki-image-right" style="max-width:300px"/
  );
  assert.match(html, /<a href="\/files\/f1"><img [^>]*src="\/uploads\/mw\/a\.jpg"/);
  assert.doesNotMatch(html, /wiki-image-caption/);
});
test('지정한 폭, 높이, 위치와 설명을 지킨다', () => {
  const html = wikiImage(file, ['없음', '섬네일', '562x562픽셀', '(참고, https://example.com/1)']);
  assert.match(html, /wiki-image-none" style="max-width:562px"/);
  assert.match(html, /max-height:562px/);
  assert.match(html, /<a href="https:\/\/example\.com\/1"[^>]*>https:\/\/example\.com\/1<\/a>\)/);
  assert.match(
    wikiImage(file, ['thumb', 'left', '120px']),
    /wiki-image-left" style="max-width:120px"/
  );
});
test('프레임없음은 테두리와 설명이 없고, 1픽셀은 기본 크기로 본다', () => {
  const html = wikiImage(file, ['프레임없음', '링크=https://example.com', '설명']);
  assert.match(html, /max-width:300px/);
  assert.doesNotMatch(html, /wiki-image-thumb|wiki-image-caption|example\.com/);
  assert.match(wikiImage(file, ['섬네일', '1x1픽셀']), /max-width:300px/);
});
test('매개변수가 없으면 크기를 줄이지 않는다', () => {
  assert.doesNotMatch(wikiImage(file, []), /300px/);
});
test('설명으로 태그나 속성을 만들 수 없다', () => {
  const html = wikiImage(file, ['섬네일', '대체글="><script>', '<b onclick="x">']);
  assert.doesNotMatch(html, /<script|<b /);
});
// previewLinks의 visit처럼 부모마다 부른다.
function joined(html: string) {
  const doc = parseFragment(html);
  (function walk(parent: DefaultTreeAdapterMap['parentNode']) {
    joinFileReferences(parent);
    for (const node of parent.childNodes) if ('childNodes' in node) walk(node);
  })(doc);
  return doc;
}
const join = (html: string) => serialize(joined(html));
test('속성 속의 파일 표기로 이벤트 속성을 만들 수 없다', () => {
  const html =
    '<a title="[[파일:x|<a b">foo</a>]] <b title=" onmouseover=alert(document.domain) x">hi</b>';
  const names: string[] = [];
  (function walk(parent: DefaultTreeAdapterMap['parentNode']) {
    for (const node of parent.childNodes) {
      if ('attrs' in node) names.push(...node.attrs.map((a) => a.name));
      if ('childNodes' in node) walk(node);
    }
  })(parseFragment(join(html)));
  assert.deepEqual(names, ['title', 'title']);
});
test('자동 링크로 갈라진 파일 표기를 한 글자 노드로 잇는다', () => {
  const url = '<a href="https://x.y/1">https://x.y/1</a>';
  for (const [before, after] of [
    ['[[파일:a.png|섬네일|(참고 ', ')]] 끝'], // 5170
    ['[[파일:a.png|링크=', ']] [[파일:b.png|링크='], // 1912
  ]) {
    const html = '<p>' + before + url + after + (after.endsWith('=') ? url + ']]' : '') + '</p>';
    const p = joined(html).childNodes[0] as DefaultTreeAdapterMap['element'];
    assert.equal(p.childNodes.length, 1);
    assert.equal(serialize(p), html.slice(3, -4).replace(/<a [^>]*>|<\/a>/g, ''));
  }
});
test('다른 요소를 건너거나 닫히지 않은 표기는 잇지 않는다', () => {
  for (const html of [
    '<p>[[파일:a.png|<code>x</code>]]</p>',
    '<p>[[파일:a.png|<a href="u"><b>x</b></a>]]</p>',
    '<p>[[파일:a.png|<a href="u">x</a> 끝</p>',
    '<p>[[파일:a.png|<a href="u">[x</a>]]</p>',
  ])
    assert.equal(join(html), html);
});
test('객체의 기본 속성 이름은 종류나 위치가 아니라 설명이다', () => {
  const html = wikiImage(file, ['섬네일', 'constructor']);
  assert.match(html, /wiki-image-thumb wiki-image-right"/);
  assert.match(html, /wiki-image-caption">constructor</);
});
