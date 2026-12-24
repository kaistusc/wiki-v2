import assert from 'node:assert/strict';
import test from 'node:test';

import { legacyWikiPath } from '../lib/legacyWiki';

const page = { title: '프로젝트:학생 회칙/본문', path: 'mw-page/123' };
test('기존 주소의 공백, 하위 문서와 한글 정규화를 처리한다', () => {
  assert.equal(
    legacyWikiPath('프로젝트:학생_회칙/본문'.normalize('NFD'), [page]),
    '/docs/mw-page/123'
  );
});
test('없는 제목, 중복 제목, 휴지통 및 상위 경로를 연결하지 않는다', () => {
  assert.equal(legacyWikiPath(page.title, []), null);
  assert.equal(legacyWikiPath(page.title, [page, page]), null);
  for (const path of ['__trash__/1', '../admin', '//host'])
    assert.equal(legacyWikiPath(page.title, [{ ...page, path }]), null);
});
