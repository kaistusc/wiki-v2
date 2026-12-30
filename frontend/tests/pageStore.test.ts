import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

import { pool } from '../lib/db';
import { historyItem, publicPageId } from '../lib/pageStore';
import { checkPageWasDeleted, deletedLogPages } from '../lib/wiki';

const row = {
  versionId: 1,
  versionDate: '2026-01-01T00:00:00.000Z',
  authorId: 1,
  authorName: '가',
  displayAuthorId: 2,
  displayAuthorName: '나',
  first: false,
  before: 'a',
  after: 'a',
  editMessage: null,
  isMinor: null,
  byteSize: null,
  byteDiff: null,
  editDate: '2026-01-02T00:00:00.000Z',
};

void test('move is detected from the previous path', () => {
  const moved = historyItem({ ...row, after: 'b' });
  assert.deepEqual([moved.actionType, moved.valueBefore, moved.valueAfter], ['move', 'a', 'b']);
  const edited = historyItem(row);
  assert.deepEqual(
    [edited.actionType, edited.valueBefore, edited.valueAfter],
    ['edit', null, null]
  );
  assert.equal(historyItem({ ...row, first: true }).actionType, 'initial');
  assert.equal(edited.displayAuthorName, '나');
  assert.equal(edited.displayDate, '2026-01-02T00:00:00.000Z');
});

void test('private and trashed pages are not public', async (t) => {
  const query = t.mock.method(pool, 'query', async () => ({ rows: [] }));
  assert.equal(await publicPageId(7), false);
  const [sql, values] = query.mock.calls[0].arguments as unknown as [string, unknown[]];
  assert.match(sql, /NOT p\."isPrivate" AND p\."isPublished" AND p\."localeCode"='en'/);
  assert.match(sql, /left\(p\.path,10\)<>'__trash__\/'/);
  assert.deepEqual(values, [7]);
  for (const id of [0, -1, 1.5, NaN, 2147483648]) assert.equal(await publicPageId(id), false);
  assert.equal(query.mock.callCount(), 1);
});

void test('anonymous public log has no deleted pages', async (t) => {
  createRequire(process.cwd() + '/')('next/headers').cookies = async () => ({
    get: () => undefined,
  });
  const query = t.mock.method(pool, 'query', async () => ({ rows: [] }));
  assert.deepEqual(await deletedLogPages(), []);
  assert.equal(query.mock.callCount(), 0);
});

void test('deleted notice finds any trash entry', async (t) => {
  const query = t.mock.method(pool, 'query', async () => ({ rows: [{}] }));
  assert.equal(await checkPageWasDeleted('a_b'), true);
  const [sql, values] = query.mock.calls[0].arguments as unknown as [string, unknown[]];
  assert.match(sql, /starts_with\(path,\$1\)/);
  assert.deepEqual(values, ['__trash__/a_b__deleted__']);
});
