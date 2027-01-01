// Integration test against a throwaway PostgreSQL with the Wiki.js schema, never a real wiki:
// DB_USER is a role with the participant_app grants, DB_FIXTURE_USER may write the fixtures.
// DB_HOST=127.0.0.1 DB_NAME=participation DB_USER=participant_app DB_FIXTURE_USER=postgres \
//   pnpm dlx tsx --test tests/pageStore.db.test.ts
// Run it again with NEXT_PUBLIC_KAI_DEV=1: both modes must read the same.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { after, before, beforeEach, test } from 'node:test';

import { Pool } from 'pg';

import { databaseConfig, pool } from '../lib/db';
import { devMode } from '../lib/siteMode';
import { revisionFormat, revisionFormats } from '../lib/importedPage';
import { canReadPage } from '../lib/pageAccess';
import { categoryHistory, ensureCategoryHistory } from '../lib/categoryHistory';
import { publicPageId, readHistory, readPage, readVersion } from '../lib/pageStore';
import {
  changeMembership,
  checkPageWasDeleted,
  deletedLogPages,
  fetchAllPages,
  getWikiPage,
  readPublishedRevision,
  restoreRevision,
  restoreTestPage,
  saveDocument,
  softDeleteWikiPage,
} from '../lib/wiki';

assert.ok(process.env.DB_FIXTURE_USER, 'DB_FIXTURE_USER is required');
const admin = new Pool({ ...databaseConfig, user: process.env.DB_FIXTURE_USER });

// Pages: 1 edited three times, 2 moved, 3 trashed, 4 private, 5 unpublished.
const base = 2000000000;
const [plain, moved, trash, secret, draft] = [1, 2, 3, 4, 5].map((n) => base + n);
const [writer, manager] = [base + 1, base + 2];
const stamp = (n: number) => `2026-01-0${n}T00:00:00.000Z`;

let user: number | null = null;
const sent: string[] = [];

async function cleanup() {
  await ensureCategoryHistory();
  for (const sql of [
    `DELETE FROM wiki_category_history WHERE source_id>${base}`,
    `DELETE FROM wiki_revision_meta WHERE page_id>${base}`,
    `DELETE FROM "pageHistory" WHERE "pageId">${base}`,
    `DELETE FROM pages WHERE id>${base}`,
    `DELETE FROM tags WHERE id>${base}`,
    `DELETE FROM users WHERE id>${base}`,
    `DELETE FROM groups WHERE id>${base}`,
  ])
    await admin.query(sql);
}

async function snapshot(
  id: number,
  page: number,
  author: number,
  path: string,
  body: string,
  day: number
) {
  await admin.query(
    `INSERT INTO "pageHistory"(id,"pageId","authorId",path,title,hash,content,"contentType","createdAt","versionDate","localeCode","editorKey")
    VALUES($1,$2,$3,$4,'제목','',$5,'markdown',$6,$7,'en','markdown')`,
    [base + id, page, base + author, path, body, stamp(day), stamp(Math.max(1, day - 1))]
  );
}

before(async () => {
  // Stand in for the request cookies and for Wiki.js, which may only receive the profile query and writes.
  const headers = createRequire(process.cwd() + '/')('next/headers');
  headers.cookies = async () => ({
    get: (name: string) => (user && name === 'wikijs_token' ? { value: 'member' } : undefined),
  });
  globalThis.fetch = async (_url, init) => {
    const { query, variables: v } = JSON.parse(String(init?.body));
    if (query.includes('profile'))
      return Response.json({ data: { users: { profile: { id: user, name: '', email: '' } } } });
    if (/^\s*mutation MovePage\(/.test(query)) {
      await admin.query('UPDATE pages SET path=$2 WHERE id=$1', [v.id, v.path]);
      return Response.json({ data: { pages: { move: { responseResult: { succeeded: true } } } } });
    }
    assert.match(query, /^\s*mutation UpdatePage\(/, 'reads must not go through Wiki.js');
    sent.push(v.content);
    const { rows } = await admin.query('SELECT * FROM pages WHERE id=$1', [v.id]);
    const now = new Date().toISOString();
    await admin.query(
      `INSERT INTO "pageHistory"(id,"pageId","authorId",path,title,hash,content,"contentType","createdAt","versionDate")
      VALUES((SELECT max(id)+1 FROM "pageHistory"),$1,$2,$3,$4,'',$5,'markdown',$6,$7)`,
      [v.id, rows[0].authorId, rows[0].path, rows[0].title, rows[0].content, now, rows[0].updatedAt]
    );
    await admin.query(
      'UPDATE pages SET content=$2,"authorId"=$3,"updatedAt"=$4,path=$5 WHERE id=$1',
      [v.id, v.content, user, now, v.path]
    );
    return Response.json({ data: { pages: { update: { responseResult: { succeeded: true } } } } });
  };
});

beforeEach(async () => {
  user = null;
  sent.length = 0;
  await cleanup();
  await admin.query(`INSERT INTO locales(code,name,"nativeName","createdAt","updatedAt")
    VALUES('en','English','English','','') ON CONFLICT DO NOTHING`);
  await admin.query(`INSERT INTO authentication(key,"strategyKey","displayName",config,"domainWhitelist","autoEnrollGroups")
    VALUES('local','local','Local','{}','[]','[]') ON CONFLICT DO NOTHING`);
  await admin.query(
    `INSERT INTO editors(key,config) VALUES('markdown','{}') ON CONFLICT DO NOTHING`
  );
  for (const [n, name] of [
    [1, '가'],
    [2, '나'],
    [3, '다'],
  ] as const)
    await admin.query(
      `INSERT INTO users(id,email,name,"createdAt","updatedAt") VALUES($1,$2,$3,'','')`,
      [base + n, base + n + '@example.invalid', name]
    );
  for (const [id, roles] of [
    [writer, ['read:pages', 'write:pages']],
    [manager, ['read:pages', 'write:pages', 'manage:pages', 'delete:pages']],
  ] as const) {
    await admin.query(
      `INSERT INTO groups(id,name,permissions,"pageRules","createdAt","updatedAt") VALUES($1,'g',$2,$3,'','')`,
      [
        id,
        JSON.stringify(roles),
        JSON.stringify([{ match: 'START', path: '', roles, locales: ['en'] }]),
      ]
    );
    await admin.query('INSERT INTO "userGroups"("userId","groupId") VALUES($1,$1)', [id]);
  }
  for (const [id, path, priv, pub] of [
    [plain, 'store-test', false, true],
    [moved, 'store-new', false, true],
    [trash, '__trash__/store-gone__deleted__20260101-000000', false, true],
    [secret, 'store-secret', true, true],
    [draft, 'store-draft', false, false],
  ] as const)
    await admin.query(
      `INSERT INTO pages(id,path,title,hash,content,"contentType","createdAt","updatedAt","localeCode","authorId","creatorId","isPrivate","isPublished")
      VALUES($1,$2,'제목','','셋','markdown',$3,$4,'en',$5,$5,$6,$7)`,
      [id, path, stamp(1), stamp(3), base + 3, priv, pub]
    );
  // Both first rows share versionDate, as in the migrated data.
  await snapshot(1, plain, 1, 'store-test', '', 1);
  await snapshot(2, plain, 1, 'store-test', '하나', 2);
  await snapshot(3, plain, 2, 'store-test', '둘', 3);
  await snapshot(4, moved, 1, 'store-old', '', 1);
  await snapshot(5, moved, 1, 'store-old', '셋', 2);
  await snapshot(6, moved, 2, 'store-new', '셋', 3);
  for (const [i, id] of [trash, secret, draft].entries())
    await snapshot(7 + i, id, 1, 'store-hidden', '숨은 본문', 1);
  await admin.query(
    `INSERT INTO tags(id,tag,"createdAt","updatedAt") VALUES($1,'분류:store','','')`,
    [base + 1]
  );
  await admin.query('INSERT INTO "pageTags"("pageId","tagId") VALUES($1,$2)', [plain, base + 1]);
});

after(async () => {
  await cleanup();
  await admin.end();
  await pool.end();
});

void test('history is ordered by id and names the author of each result', async () => {
  const history = await readHistory(plain);
  assert.deepEqual(
    history.map((h) => [h.versionId - base, h.displayAuthorName, h.actionType]),
    [
      [3, '다', 'edit'],
      [2, '나', 'edit'],
      [1, '가', 'initial'],
    ]
  );
  assert.deepEqual(
    (await readHistory(plain, 1, 1)).map((h) => h.versionId),
    [base + 2]
  );
  assert.equal(history[0].displayDate, stamp(3));
  const [, edit] = await readHistory(moved);
  assert.deepEqual(
    [edit.actionType, edit.valueBefore, edit.valueAfter],
    ['move', 'store-old', 'store-new']
  );
});

void test('a version holds the text before its edit and points to the next row', async () => {
  const version = await readVersion(plain, base + 2);
  assert.equal(version?.content, '하나');
  assert.equal(version?.nextHistoryId, base + 3);
  assert.equal(version?.authorId, String(base + 1));
  assert.equal((await readVersion(plain, base + 3))?.nextHistoryId, null);
  assert.equal(await readVersion(plain, base + 5), null);
  assert.equal(await readVersion(plain, 2 ** 40), null);
  assert.deepEqual((await readPage(plain))?.tags, [{ tag: '분류:store' }]);
  assert.equal((await readPage(plain))?.updatedAt, stamp(3));
});

void test('only members who could open hidden pages in Wiki.js still can', async () => {
  const access = async () =>
    Promise.all([plain, moved, trash, secret, draft].map((id) => canReadPage(id)));
  assert.equal(await publicPageId(secret), false);
  assert.deepEqual(await access(), [true, true, false, false, false]);
  assert.equal(await getWikiPage('store-secret'), undefined);
  assert.equal(await getWikiPage('__trash__/store-gone__deleted__20260101-000000'), undefined);
  assert.equal(await readPublishedRevision(secret, base + 8), null);
  assert.equal((await readPublishedRevision(plain, base + 1))?.content, '하나');
  user = writer;
  assert.deepEqual(await access(), [true, true, false, false, false]);
  user = manager;
  assert.deepEqual(await access(), [true, true, true, true, true]);
  assert.equal((await getWikiPage('store-secret')).content, '셋');
  assert.equal((await readPublishedRevision(secret, base + 8))?.content, '셋');
});

void test('a member with only write:pages can save, restore and see the new revision', async () => {
  user = writer;
  const options = { sourceId: plain, sourcePath: 'store-test', baseVersion: stamp(3) };
  const saved = await saveDocument('제목', '', '넷', { ...options, editMessage: '요약' });
  assert.deepEqual(saved, { path: 'store-test' });
  const [latest] = await readHistory(plain);
  assert.deepEqual([latest.editMessage, latest.displayAuthorName], ['요약', '가']);
  const stale = await saveDocument('제목', '', '다섯', options);
  assert.ok('stale' in stale);
  const current = (await readPage(plain))!;
  assert.deepEqual(await restoreRevision(plain, base + 1, current.updatedAt), {
    path: 'store-test',
  });
  assert.deepEqual(sent, ['넷', '하나']);
});

void test('a member with only write:pages cannot read, overwrite or publish hidden pages', async () => {
  user = writer;
  for (const [id, path] of [
    [secret, 'store-secret'],
    [draft, 'store-draft'],
  ] as const) {
    for (const baseVersion of ['x', stamp(3)]) {
      const options = { sourceId: id, sourcePath: path, baseVersion };
      const saved = await saveDocument('제목', '', '덮어씀', options);
      assert.deepEqual(Object.keys(saved), ['error']);
    }
    assert.ok('error' in (await changeMembership(id, path, ['공개'], [])));
  }
  assert.deepEqual(sent, []);
  user = manager;
  assert.ok('success' in (await changeMembership(draft, 'store-draft', ['공개'], [])));
});

void test('a hidden page moved outside its manager area is still saved completely', async () => {
  const rule = (path: string, roles: string[]) => ({
    match: 'START',
    path,
    roles,
    locales: ['en'],
  });
  await admin.query('UPDATE groups SET "pageRules"=$2 WHERE id=$1', [
    manager,
    JSON.stringify([
      rule('', ['read:pages', 'write:pages']),
      rule('store-secret', ['read:pages', 'write:pages', 'manage:pages']),
    ]),
  ]);
  user = manager;
  const options = { sourceId: secret, sourcePath: 'store-secret', baseVersion: stamp(3) };
  assert.deepEqual(await saveDocument('outside-store', '', '옮김', options), {
    path: 'outside-store',
  });
  const page = await readPage(secret);
  assert.deepEqual([page?.path, page?.content], ['outside-store', '옮김']);
});

void test('category history hides the titles of trashed and private pages', async () => {
  await ensureCategoryHistory();
  await admin.query("UPDATE pages SET title='분류:store' WHERE id=$1", [moved]);
  for (const id of [plain, trash, secret])
    await admin.query(
      `INSERT INTO wiki_category_history(category_id,category_name,source_id,message) VALUES($1,'store',$2,$3)`,
      [moved, id, String(id - base)]
    );
  assert.deepEqual(
    (await categoryHistory(moved)).map((h) => h.editMessage),
    ['1']
  );
});

void test('an imported revision is restored only in the format of the page', async () => {
  const tables = ['mw_draft_backup', 'mw_preview_revision', 'mw_history_backup'];
  await admin.query(`CREATE TABLE IF NOT EXISTS mw_draft_backup(id int PRIMARY KEY,content text);
    CREATE TABLE IF NOT EXISTS mw_preview_revision(original int PRIMARY KEY,target int UNIQUE);
    CREATE TABLE IF NOT EXISTS mw_history_backup(id int PRIMARY KEY,content text NOT NULL)`);
  const role = process.env.DB_USER;
  process.env.WIKI_MEDIAWIKI_COMPAT = '1';
  try {
    // All rows were imported. The text of revision 1 is in row 2, and row 3 has its original back.
    await admin.query(`GRANT SELECT ON ${tables} TO ${role}`);
    await admin.query('INSERT INTO mw_draft_backup VALUES($1,$2)', [plain, '']);
    await admin.query('INSERT INTO mw_preview_revision SELECT n,n FROM unnest($1::int[]) n', [
      [1, 2, 3, 4, 5, 6].map((n) => base + n),
    ]);
    await admin.query('INSERT INTO mw_history_backup VALUES($1,$2)', [base + 3, '# 둘']);
    const formats = () => revisionFormats(plain, [null, base + 3, base + 2]);
    assert.deepEqual(await formats(), ['wikitext', 'wikitext', 'converted']);
    assert.equal(await revisionFormat(moved, base + 5), 'markdown');
    user = writer;
    assert.ok('error' in (await restoreRevision(plain, base + 1, stamp(3))));
    assert.deepEqual(sent, []);
    // Restoring revision 2 saves the current text as row 10, which was never imported.
    assert.ok('path' in (await restoreRevision(plain, base + 2, stamp(3))));
    assert.deepEqual(sent, ['둘']);
    const revision = await readPublishedRevision(plain, base + 3);
    assert.deepEqual([revision?.content, revision?.format], ['셋', 'wikitext']);
    for (const table of tables) {
      for (const [off, on] of [
        [`REVOKE SELECT ON ${table} FROM ${role}`, `GRANT SELECT ON ${table} TO ${role}`],
        [`ALTER TABLE ${table} RENAME TO mw_away`, `ALTER TABLE mw_away RENAME TO ${table}`],
      ]) {
        await admin.query(off);
        try {
          assert.deepEqual((await formats()).slice(1), ['converted', 'converted'], off);
          assert.equal((await readPublishedRevision(plain, base + 1))?.content, '하나');
        } finally {
          await admin.query(on);
        }
      }
    }
  } finally {
    delete process.env.WIKI_MEDIAWIKI_COMPAT;
    for (const [table, column] of [
      ['mw_draft_backup', 'id'],
      ['mw_preview_revision', 'target'],
      ['mw_history_backup', 'id'],
    ])
      await admin.query(`DELETE FROM ${table} WHERE ${column}>${base}`);
  }
});

void test('lists hide trash from readers and the public log stays open', async () => {
  const paths = (await fetchAllPages()).map((p) => p.path).filter((p) => p.includes('store-'));
  assert.deepEqual(paths, ['store-new', 'store-test']);
  assert.deepEqual(await deletedLogPages(), []);
  assert.equal(await checkPageWasDeleted('store-gone'), true);
  assert.equal(await checkPageWasDeleted('store_gone'), false);
  user = writer;
  assert.deepEqual(await deletedLogPages(), []);
  user = manager;
  assert.deepEqual(
    (await deletedLogPages()).filter((p) => p.id > base).map((p) => p.id),
    [trash]
  );
});

void test('a manager can still trash a page, and restore it on the test site', async () => {
  user = writer;
  await assert.rejects(softDeleteWikiPage(plain, 'store-test'), /권한/);
  user = manager;
  await softDeleteWikiPage(plain, 'store-test');
  const { path } = (await readPage(plain))!;
  assert.match(path, /^__trash__\/store-test__deleted__/);
  assert.equal(await publicPageId(plain), false);
  assert.equal(await restoreTestPage(plain, path), devMode);
  if (devMode) assert.equal((await readPage(plain))?.path, 'store-test');
  const [latest] = await readHistory(plain);
  assert.equal(latest.editMessage, devMode ? '문서 복구' : '문서 삭제');
  assert.equal(latest.actionType, 'move');
});
