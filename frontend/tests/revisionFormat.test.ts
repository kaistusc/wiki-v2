import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test, { afterEach, beforeEach } from 'node:test';

import { Pool } from 'pg';

import { pool } from '../lib/db';
import { revisionFormat, revisionFormats } from '../lib/importedPage';
import { readPublishedRevision, restoreRevision } from '../lib/wiki';

const before = process.env.WIKI_MEDIAWIKI_COMPAT;
beforeEach(() => {
  process.env.WIKI_MEDIAWIKI_COMPAT = '1';
});
afterEach(() => {
  if (before === undefined) delete process.env.WIKI_MEDIAWIKI_COMPAT;
  else process.env.WIKI_MEDIAWIKI_COMPAT = before;
});

// Page 1 is edited as wikitext. Rows 11 and 12 were imported, and only 12 has its original text back.
async function answer(sql: string, values: unknown[]) {
  if (sql.includes('mw_preview_revision'))
    return { rows: (values[0] as number[]).filter((id) => id === 11).map((id) => ({ id })) };
  if (sql.includes('mw_draft_backup')) return { rows: values[0] === 1 ? [{}] : [] };
  if (sql.includes('wiki_revision_meta'))
    return { rows: [{ createdAt: '2026-01-01T00:00:00.000Z', next: 11 }] };
  if (sql.includes('FROM "pageHistory" h'))
    return { rows: [{ title: '제목', content: '# 옛 글', path: 'a' }] };
  if (sql.includes('FROM pages p'))
    return { rows: [{ id: 1, title: '제목', content: '= 글 =', path: 'a', updatedAt: 'v1' }] };
  throw new Error('unexpected query: ' + sql);
}

void test('a revision takes the format of the row that holds its text', async (t) => {
  const query = t.mock.method(pool, 'query', answer);
  assert.deepEqual(await revisionFormats(1, [null, 13, 12, 11]), [
    'wikitext',
    'wikitext',
    'wikitext',
    'converted',
  ]);
  assert.equal(await revisionFormat(2, 11), 'markdown');
  query.mock.resetCalls();
  delete process.env.WIKI_MEDIAWIKI_COMPAT;
  assert.equal(await revisionFormat(1, 11), 'markdown');
  assert.equal(query.mock.callCount(), 0);
});

void test('missing tables or grants only block restoring', async (t) => {
  for (const code of ['42P01', '42501']) {
    const query = t.mock.method(pool, 'query', async (sql: string, values: unknown[]) => {
      if (sql.includes('mw_preview_revision')) throw Object.assign(new Error(), { code });
      return answer(sql, values);
    });
    assert.deepEqual(await revisionFormats(1, [null, 13]), ['wikitext', 'converted']);
    assert.equal((await readPublishedRevision(1, 10))?.content, '# 옛 글');
    query.mock.restore();
  }
  t.mock.method(pool, 'query', async () => {
    throw Object.assign(new Error('down'), { code: 'ECONNREFUSED' });
  });
  await assert.rejects(revisionFormat(1, 11), /down/);
});

void test('a converted revision is not restored', async (t) => {
  createRequire(process.cwd() + '/')('next/headers').cookies = async () => ({
    get: () => undefined,
  });
  t.mock.method(Pool.prototype, 'connect', async () => ({
    query: async () => ({ rows: [] }),
    release() {},
  }));
  t.mock.method(pool, 'query', answer);
  const save = t.mock.method(globalThis, 'fetch', async () => Response.json({}));
  assert.deepEqual(await restoreRevision(1, 10, 'v1'), {
    error: '이 판은 옮겨 오면서 형식이 바뀌어 아직 되돌릴 수 없습니다.',
  });
  assert.equal(save.mock.callCount(), 0);
});
