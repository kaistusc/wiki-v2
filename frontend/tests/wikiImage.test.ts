import assert from 'node:assert/strict';
import test from 'node:test';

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
test('자동 링크로 갈라진 파일 표기를 다시 잇는다', () => {
  assert.equal(
    joinFileReferences(
      '<p>[[파일:a.png|섬네일|(참고 <a href="https://x.y/1">https://x.y/1</a>)]] <a href="/z">z</a></p>'
    ),
    '<p>[[파일:a.png|섬네일|(참고 https://x.y/1)]] <a href="/z">z</a></p>'
  );
});
