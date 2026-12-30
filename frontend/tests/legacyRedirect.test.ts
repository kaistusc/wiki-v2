import assert from 'node:assert/strict';
import test from 'node:test';

import { pool } from '../lib/db';
import type { LegacyTarget } from '../lib/legacyWiki';

// 문서 목록은 요청 안에서만 읽을 수 있어, 볼 수 있는 문서가 하나뿐인 목록으로 바꿔 둔다.
const directory = require.resolve('../lib/pageDirectory');
require.cache[directory] = {
  exports: { pageDirectory: async () => [{ id: 1, path: 'a/학칙', title: '학칙' }] },
} as NodeModule;
void test('볼 수 있는 문서로만 보내고 나머지는 구별되지 않게 한다', async (t) => {
  const { legacyLocation } = await import('../lib/legacyRedirect');
  // 원본 번호 255는 볼 수 있는 문서 1, 256은 비공개 문서 9다.
  const query = async (sql: string, [id]: number[]) => ({
    rows: id === 255 ? [{ page: 1, version: 7 }] : id === 256 ? [{ page: 9, version: 8 }] : [],
  });
  t.mock.method(pool, 'query', query as never);
  const to = (target: LegacyTarget) => legacyLocation(target);
  const doc = '/docs/a/' + encodeURIComponent('학칙');

  assert.equal(await to({ kind: 'home' }), '/');
  assert.equal(await to({ kind: 'title', title: '학칙', mode: 'edit' }), doc + '?mode=edit');
  assert.equal(await to({ kind: 'title', title: '특수:모든문서', mode: 'edit' }), '/docs/allpages');
  assert.equal(await to({ kind: 'page', id: 255, mode: 'history' }), doc + '?mode=history');
  assert.equal(await to({ kind: 'revision', id: 255 }), '/revision/1/7');
  for (const id of [256, 257]) {
    assert.equal(await to({ kind: 'page', id }), '/special');
    assert.equal(await to({ kind: 'revision', id }), '/special');
  }
  for (const title of [
    '비공개',
    '//evil.example',
    '\\\\evil.example',
    '../../admin',
    'https://a.b',
  ])
    assert.equal(await to({ kind: 'title', title }), '/search?q=' + encodeURIComponent(title));
  assert.equal(await to({ kind: 'search', query: 'a&b=//c' }), '/search?q=a%26b%3D%2F%2Fc');
});
