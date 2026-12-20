import assert from 'node:assert/strict';
import test from 'node:test';

import { categoryItems, pageItems, treeRoots } from '../lib/directory';
import { categoryIndex } from '../lib/organization';

void test('문서는 경로상 가장 가까운 상위 문서 아래 표시한다', () => {
  const items = pageItems(
    ['a', 'a/b', 'a/b/c', 'a/d/e', 'ab'].map((path, id) => ({ path, id, title: path }))
  );
  assert.deepEqual(
    treeRoots(items).map((i) => i.key),
    ['a', 'ab']
  );
  assert.deepEqual(items[0].children, ['a/b', 'a/d/e']);
  assert.deepEqual(items[1].children, ['a/b/c']);
});
void test('여러 상위 분류와 독립된 순환 분류를 누락하지 않는다', () => {
  const items = categoryItems(
    categoryIndex([
      { id: 1, path: 'child', title: '분류:자식', tags: ['분류:가', '분류:나'] },
      { id: 2, path: 'x', title: '분류:다', tags: ['분류:라'] },
      { id: 3, path: 'y', title: '분류:라', tags: ['분류:다'] },
    ])
  );
  assert.deepEqual(
    treeRoots(items).map((i) => i.key),
    ['가', '나', '다']
  );
  assert.deepEqual(
    items.slice(0, 2).map((i) => i.children),
    [['자식'], ['자식']]
  );
});
