// Integration test against the local Wiki.js DB:
// pnpm dlx tsx --env-file=.env.local --test tests/debate.db.test.ts
import assert from 'node:assert/strict';
import { after, test } from 'node:test';

import { pool } from '../lib/db';
import { addComment, createThread, getThread, moderate, userThreads } from '../lib/debate';

after(async () => {
  await pool.query('DELETE FROM wiki_debate_thread WHERE page_id IN (-71, -72)');
  await pool.end();
});

void test('createThread + addComment numbering', async () => {
  const id = await createThread(-71, 1, '주제', '첫 댓글');
  assert.equal(await addComment(id, 1, '둘째'), 2);
  const t = await getThread(-71, id);
  assert.deepEqual(
    t!.comments.map((c) => c.seq),
    [1, 2]
  );
  assert.equal(t!.thread.commentCount, 2);
});

void test('concurrent comments get distinct seq', async () => {
  const id = await createThread(-71, 1, '동시', '1');
  const seqs = await Promise.all([1, 2, 3, 4, 5].map((n) => addComment(id, 1, String(n))));
  assert.deepEqual([...seqs].sort(), [2, 3, 4, 5, 6]);
});

void test('addComment rejects when not open', async () => {
  const id = await createThread(-71, 1, '중지', '1');
  assert.equal(await moderate(id, 1, { type: 'status', status: 'paused' }), true);
  assert.equal(await addComment(id, 1, 'x'), null);
  assert.equal(await moderate(id, 1, { type: 'status', status: 'paused' }), false);
});

void test('getThread ignores other page', async () => {
  const id = await createThread(-71, 1, '다른 문서', '1');
  assert.equal(await getThread(-72, id), null);
});

void test('hide, rename, move write system rows', async () => {
  const id = await createThread(-71, 1, '옛 주제', '1');
  assert.equal(await moderate(id, 1, { type: 'hide', seq: 1 }), true);
  assert.equal(await moderate(id, 1, { type: 'hide', seq: 1 }), false);
  assert.equal(await moderate(id, 1, { type: 'rename', topic: '새 주제' }), true);
  assert.equal(await moderate(id, 1, { type: 'move', toPageId: -72, toTitle: '대상' }), true);
  const t = await getThread(-72, id);
  assert.equal(t!.thread.topic, '새 주제');
  assert.equal(t!.comments[0].hidden, true);
  assert.deepEqual(
    t!.comments.filter((c) => c.kind === 'system').map((c) => c.content.slice(0, 3)),
    ['#1 ', '주제를', '토론을']
  );
});

void test('getThread blanks hidden content unless includeHidden', async () => {
  const id = await createThread(-71, 1, '숨김', '민감한 내용');
  await moderate(id, 1, { type: 'hide', seq: 1 });
  assert.equal((await getThread(-71, id))!.comments[0].content, '');
  assert.equal((await getThread(-71, id, true))!.comments[0].content, '민감한 내용');
});

void test('profile threads include only visible participation on readable pages', async () => {
  const id = await createThread(-71, 991, '공개 토론', '첫 댓글');
  await addComment(id, 991, '숨길 댓글');
  await moderate(id, 991, { type: 'hide', seq: 2 });
  assert.equal((await getThread(-71, id))?.comments[0].authorId, 991);
  assert.equal((await userThreads(991, [-72], 0)).length, 0);
  const [row] = await userThreads(991, [-71], 0);
  assert.equal(row.id, id);
  assert.equal(row.comments, 1);
  assert.equal(row.seq, 1);
  await moderate(id, 991, { type: 'hide', seq: 1 });
  assert.deepEqual(await userThreads(991, [-71], 0), []);
});
