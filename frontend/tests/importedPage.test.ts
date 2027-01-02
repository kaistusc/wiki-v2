import assert from 'node:assert/strict';
import test from 'node:test';

import { pool } from '../lib/db';
import { importedMode, importedRevisionHtml } from '../lib/importedPage';

void test('가져온 자료 표시는 전용 스위치로만 켜진다', () => {
  const before = process.env.WIKI_MEDIAWIKI_COMPAT;
  delete process.env.WIKI_MEDIAWIKI_COMPAT;
  assert.equal(importedMode(), false);
  process.env.WIKI_MEDIAWIKI_COMPAT = '1';
  assert.equal(importedMode(), true);
  if (before === undefined) delete process.env.WIKI_MEDIAWIKI_COMPAT;
  else process.env.WIKI_MEDIAWIKI_COMPAT = before;
});

void test('과거 판은 문서와 판 번호를 함께 확인하며 이전 전에는 기존 표시를 유지한다', async () => {
  const query = pool.query;
  const flag = process.env.WIKI_MEDIAWIKI_COMPAT;
  try {
    process.env.WIKI_MEDIAWIKI_COMPAT = '1';
    pool.query = (async (sql: string, values: number[]) => {
      assert.match(sql, /page_id=\$1 AND version_id=\$2/);
      assert.deepEqual(values, [102199, 106346]);
      return { rows: [{ html: '<p>제62조</p>' }] };
    }) as unknown as typeof query;
    assert.equal(await importedRevisionHtml(102199, 106346), '<p>제62조</p>');
    pool.query = (async () => {
      throw Object.assign(new Error(), { code: '42P01' });
    }) as typeof query;
    assert.equal(await importedRevisionHtml(102199, 106346), undefined);
  } finally {
    pool.query = query;
    if (flag === undefined) delete process.env.WIKI_MEDIAWIKI_COMPAT;
    else process.env.WIKI_MEDIAWIKI_COMPAT = flag;
  }
});
