import assert from 'node:assert/strict';
import test from 'node:test';

import { legacyFileName, legacyTarget, legacyWikiPath } from '../lib/legacyWiki';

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

const target = (path: string, query = '') => legacyTarget(path, new URLSearchParams(query));
test('옛 주소를 해석한다', () => {
  assert.deepEqual(target(''), { kind: 'home' });
  assert.deepEqual(target('프로젝트:대문'), { kind: 'home' });
  assert.deepEqual(target('학생회칙'), { kind: 'title', title: '학생회칙' });
  assert.deepEqual(target('edit/학생회칙/본문'), {
    kind: 'title',
    title: '학생회칙/본문',
    mode: 'edit',
  });
  assert.deepEqual(target('history/학생회칙'), {
    kind: 'title',
    title: '학생회칙',
    mode: 'history',
  });
  assert.deepEqual(target('', 'title=학생회칙&action=history'), {
    kind: 'title',
    title: '학생회칙',
    mode: 'history',
  });
  assert.deepEqual(target('', 'title=다른_문서&curid=255'), { kind: 'page', id: 255 });
  assert.deepEqual(target('', 'title=학생회칙&oldid=9650&curid=255'), {
    kind: 'revision',
    id: 9650,
  });
  assert.deepEqual(target('', 'search=기숙사'), { kind: 'search', query: '기숙사' });
});
test('숫자가 아닌 번호는 쓰지 않는다', () => {
  for (const id of ['0', '-1', '1.5', '1e3', '99999999999', 'x'])
    assert.equal(target('', 'curid=' + id), null, id);
  assert.deepEqual(target('', 'title=학생회칙&oldid=0'), { kind: 'title', title: '학생회칙' });
});
test('옛 검색창 주소는 검색으로, 쓸 값이 없는 주소는 찾지 못한 것으로 본다', () => {
  assert.deepEqual(target('', 'title=특수:검색&search=기숙사'), {
    kind: 'search',
    query: '기숙사',
  });
  assert.deepEqual(target('', 'curid=255&action=edit'), { kind: 'page', id: 255, mode: 'edit' });
  assert.equal(target('', 'action=edit'), null);
  assert.equal(target('', 'curid=2147483648'), null);
});
test('옛 파일 주소에서 이름을 얻는다', () => {
  assert.equal(legacyFileName(['0', '0a', 'Logo_2x.png']), 'Logo_2x.png');
  assert.equal(
    legacyFileName(['thumb', '0', '0a', 'Logo_2x.png', '120px-Logo_2x.png']),
    'Logo_2x.png'
  );
  assert.equal(legacyFileName(['archive', '0', '0a', '20200101000000!Logo.png']), null);
  assert.equal(
    legacyFileName(['thumb', 'archive', '0', '0a', 'a!Logo.png', '120px-Logo.png']),
    null
  );
  assert.equal(legacyFileName(['0', '0a']), null);
  assert.equal(legacyFileName(['0', '0a', 'a\0.png']), null);
  assert.equal(legacyFileName(['..', '..', 'passwd']), null);
});
