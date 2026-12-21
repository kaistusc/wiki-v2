import assert from 'node:assert/strict';
import test from 'node:test';

import { changedPage } from '../lib/editConflict';
import { trashEntry } from '../lib/trash';
import { sections, replaceSection } from '../lib/sections';
import { referenceIndex, redirectId } from '../lib/references';
import { dynamicList } from '../lib/dynamicList';
import { protectedAccess } from '../lib/pageRules';

const page = {
  id: 1,
  path: 'a',
  title: 'A',
  content: 'new',
  updatedAt: 'v2',
  tags: [{ tag: '분류:회칙' }],
};
void test('동일한 판에서 시작한 편집만 바로 저장 가능하다', () => {
  assert.equal(changedPage(page, 'v2'), undefined);
  for (const version of ['v1', undefined]) {
    const result = changedPage(page, version);
    assert.ok(result?.stale);
    assert.equal(result.stale.content, 'new');
    assert.deepEqual(result.stale.organization.categories, ['회칙']);
    assert.equal(changedPage(page, result.stale.updatedAt), undefined);
    assert.ok(changedPage({ ...page, updatedAt: 'v3' }, result.stale.updatedAt));
  }
});
void test('일반 삭제 및 덮어쓰기 이동본의 원래 경로를 구분한다', () => {
  assert.deepEqual(trashEntry('__trash__/a/b__deleted__20261222-123456'), {
    original: 'a/b',
    merged: false,
  });
  assert.deepEqual(trashEntry('__trash__/가/나__merged__12-123456'), {
    original: '가/나',
    merged: true,
  });
  for (const path of [
    'a',
    '__trash__/a',
    '__trash__/../a__merged__1-1',
    '__trash__/a__deleted__bad',
  ])
    assert.equal(trashEntry(path), null);
});

void test('문단 편집은 코드 블록을 제외하고 하위 제목을 포함한다', () => {
  const body = [
    'intro',
    '## 안건',
    '~~~',
    '## 예시',
    '~~~',
    '### 하위',
    '본문',
    '## 안건',
    '둘',
  ].join('\n');
  const parts = sections(body);
  assert.deepEqual(
    parts.map((p) => [p.start, p.end]),
    [
      [1, 7],
      [5, 7],
      [7, 9],
    ]
  );
  assert.equal(
    replaceSection(body, parts[0], '## 새 안건\n없음'),
    'intro\n## 새 안건\n없음\n\n## 안건\n둘'
  );
});
void test('넘겨주기와 역링크, 틀 호출을 구별하고 코드 예시를 건너뛴다', () => {
  const pages = [
    { id: 1, path: 'a', title: '가', content: '[[wiki:2]] [나](/docs/b) {{예시}} `[[wiki:4]]`' },
    { id: 2, path: 'b', title: '나', content: '' },
    { id: 3, path: '틀:예시', title: '틀:예시', content: '' },
    { id: 4, path: 'c', title: '다', content: '#넘겨주기 [[wiki:9]]' },
  ];
  assert.equal(redirectId(pages[3].content), 9);
  assert.equal(redirectId('일반 본문\n#넘겨주기 [[wiki:9]]'), null);
  const index = referenceIndex(pages);
  assert.deepEqual([...index.incoming.get(2)!], [1]);
  assert.deepEqual([...index.calls.get(3)!], [1]);
  assert.deepEqual(index.broken, [4]);
  assert.equal(index.incoming.has(4), false);
});
void test('동적 목록은 분류별로 최근 수정된 문서만 안전하게 표시한다', () => {
  const items = [
    { title: '예전', path: 'a', tags: ['분류:기록'], updatedAt: '2025' },
    { title: '<회의>', path: 'b', tags: ['분류:기록'], updatedAt: '2026' },
    { title: '다른 분류', path: 'c', updatedAt: '2027' },
  ];
  const list = dynamicList(
    '틀:문서목록',
    new Map([
      ['분류', '기록'],
      ['개수', '1'],
    ]),
    items,
    'x'
  )!;
  assert.match(list, /&lt;회의&gt;/);
  assert.doesNotMatch(list, /예전|다른 분류/);
});
void test('보호 설정은 지정 그룹의 기존 권한만 유지한다', () => {
  const group = {
    id: 1,
    name: '편집자',
    permissions: ['write:pages', 'delete:pages'],
    page_rules: [{ path: 'a', match: 'EXACT' }],
  };
  assert.equal(protectedAccess([group], 'a', []).canEdit, false);
  assert.equal(protectedAccess([group], 'a', [1]).canEdit, true);
  assert.equal(protectedAccess([group], 'a', [1]).canDelete, false);
  assert.equal(protectedAccess([group], 'b', [1]).canEdit, false);
  assert.equal(
    protectedAccess([{ ...group, permissions: ['manage:system'] }], 'b', []).canEdit,
    true
  );
});
