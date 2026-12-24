import assert from 'node:assert/strict';
import test from 'node:test';

import { navigationPages, readerPages } from '../lib/pageSubset';

const pages = [
  { id: 1, title: '회칙', path: 'rules' },
  { id: 2, title: '전문', path: 'rules/intro' },
  { id: 3, title: '분류:자료', path: 'category' },
  { id: 4, title: '공지', path: 'notice', tags: ['분류:자료'] },
  { id: 5, title: '대문', path: 'home' },
  { id: 6, title: '회의록', path: 'minutes' },
];

void test('navigation retains category counts and lazy-loads groups with children', () => {
  const result = navigationPages(pages);
  assert.deepEqual(result.roots, ['rules']);
  assert.deepEqual(
    result.pages.map((p) => p.id),
    [3, 4]
  );
});

void test('readers get ancestors, descendants, category membership and referenced titles', () => {
  assert.deepEqual(
    readerPages(pages, 'rules', '').map((p) => p.id),
    [1, 2, 3, 4]
  );
  const link = '<a href="/write?title=' + encodeURIComponent('회의록') + '">보기</a>';
  assert.deepEqual(
    readerPages(pages, 'rules/intro', link).map((p) => p.id),
    [1, 2, 3, 4, 6]
  );
  assert.equal(readerPages(pages, 'rules', '[[wiki:5]]'), pages);
});
