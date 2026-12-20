import assert from 'node:assert/strict';
import test from 'node:test';

import { documentLayout } from '../lib/documentLayout';

void test('오른쪽 틀만 분리하고 본문과 전체 너비 틀 순서를 유지한다', () => {
  const side =
    '<div class="vt-frame vt-side"><div class="vt-box vt-side">정보</div><span>관리</span></div>';
  const full = '<div class="vt-frame vt-full">둘러보기</div>';
  assert.deepEqual(documentLayout(side + '<p>소개</p>' + full + side), {
    body: '<p>소개</p>' + full,
    side: side + side,
  });
  assert.deepEqual(documentLayout(full), { body: full, side: '' });
});

void test('맨 앞 정보상자에 붙은 줄바꿈만 제거하고 본문 줄바꿈은 보존한다', () => {
  const side = '<div class="vt-frame vt-side">정보</div>';
  const text = '그냥 여기에 내용을 쭉 쓰면 되나?<br>다음 줄';
  assert.equal(documentLayout(side + '<br>\n' + text).body, text);
  assert.equal(
    documentLayout(side + '<p><br></p><p><br>' + text + '</p>').body,
    '<p>' + text + '</p>'
  );
  assert.equal(
    documentLayout('<p>첫 줄</p>' + side + '<br>다음 줄').body,
    '<p>첫 줄</p><br>다음 줄'
  );
});
