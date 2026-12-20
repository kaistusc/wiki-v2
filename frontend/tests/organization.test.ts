import assert from 'node:assert/strict';
import test from 'node:test';

import {
  membershipChanges,
  pagesByTitle,
  ancestors,
  categoryIndex,
  categoryHref,
  storedBody,
  visibleBody,
  categoryBranch,
  extractCategories,
  organization,
  pageTags,
} from '../lib/organization';
import { calculatePermissions } from '../lib/pageRules';
import { findDocumentConflict } from '../lib/documentConflict';
import { editorToStorage, storageToEditor } from '../lib/wikiLinkTransform';

const tags = (...categories: string[]) => pageTags([], { categories, space: false });
const pages = [
  { id: 1, path: '학생회', title: '학생회', tags: tags('학생자치', 'KAIST') },
  { id: 2, path: '학생회/회의록', title: '회의록', tags: tags('기록') },
  { id: 3, path: '분류:학생자치', title: '분류:학생자치', tags: tags('학생사회') },
];

void test('분류와 단체 대표 지정은 일반 태그를 보존하고 중복을 제거한다', () => {
  const stored = pageTags(['other', ...tags('기존')], {
    categories: ['KAIST', '학부_총학생회', '학부 총학생회'],
    space: true,
  });
  assert.equal(stored[0], 'other');
  assert.deepEqual(organization(stored.map((t) => t.toLowerCase())), {
    categories: ['KAIST', '학부 총학생회'],
    space: true,
  });
  assert.deepEqual(pageTags(stored, { categories: [], space: false }), ['other']);
});
void test('분류 문서는 상위 분류의 일반 문서 목록과 분리된다', () => {
  const index = categoryIndex(pages);
  assert.deepEqual(index.find((g) => g.name === '학생사회')?.children, ['학생자치']);
  assert.deepEqual(index.find((g) => g.name === '학생사회')?.members, []);
  assert.deepEqual(index.find((g) => g.name === '학생자치')?.members, [pages[0]]);
  assert.equal(index.find((g) => g.name === '학생자치')?.description?.id, 3);
});
void test('분류 문법은 코드 예시와 일반 링크를 제외하고 인식한다', () => {
  const source = '본문 [[분류:학교 생활]] [[Category:학생사회]]\n`[[분류:무시]]`\n[[:분류:링크]]';
  const parsed = extractCategories(editorToStorage(source, new Map()));
  assert.deepEqual(parsed.categories, ['학교 생활', '학생사회']);
  assert.match(parsed.content, /무시/);
  assert.match(parsed.content, /categories\?name=/);
});
void test('단체별 동명 문서는 별개이며 경로와 기존 링크를 보존한다', () => {
  const duplicate = { id: 4, title: '회의록', path: '동아리/회의록' };
  assert.equal(pagesByTitle([duplicate, ...pages], '학생회/규칙').get('회의록')?.id, 2);
  assert.equal(pagesByTitle([...pages, duplicate], '동아리').get('회의록')?.id, 4);
  assert.equal(findDocumentConflict(pages, '회의록', '학생회')?.id, 2);
  assert.equal(findDocumentConflict(pages, '회의록', '동아리'), undefined);
  assert.deepEqual(
    ancestors('학생회/회의록/제1차', pages).map((a) => a.label),
    ['학생회', '회의록']
  );
  const map = new Map<number, { title: string; path: string }>([
    [2, pages[1]],
    [4, { title: '회의록', path: '동아리/회의록' }],
  ]);
  assert.match(storageToEditor('[[wiki:2]]', map), /학생회|%ED%95%99/);
});
void test('상위 경로 권한을 상속하고 구체적인 하위 제한을 우선한다', () => {
  const roles = ['write:pages'];
  const groups = [
    {
      id: 1,
      name: '학생회',
      permissions: roles,
      page_rules: [
        { match: 'EXACT', path: '학생회', roles },
        { match: 'START', path: '학생회/', roles },
        { match: 'START', path: '학생회/기밀', roles, deny: true },
      ],
    },
  ];
  assert.equal(calculatePermissions(groups, '학생회').canEdit, true);
  assert.equal(calculatePermissions(groups, '학생회/회의록/제1차').canCreate, true);
  assert.equal(calculatePermissions(groups, '학생회/기밀/제1차').canEdit, false);
  assert.equal(calculatePermissions(groups, '학생회관').canEdit, false);
});

void test('상위 분류 후보에서 자신과 모든 하위 분류를 제외하고 순환 관계도 안전하게 처리한다', () => {
  const index = categoryIndex([
    ...pages,
    { id: 4, path: '분류:단체', title: '분류:단체', tags: tags('학생자치') },
    { id: 5, path: '분류:학생사회', title: '분류:학생사회', tags: tags('단체') },
  ]);
  assert.deepEqual(categoryBranch(index, '학생사회'), new Set(['학생사회', '학생자치', '단체']));
  assert.deepEqual(categoryBranch(index, ''), new Set());
});

void test('분류 문서가 있으면 실제 저장 경로로 바로 이동한다', () => {
  assert.equal(categoryHref('학생자치', pages), '/docs/분류:학생자치');
  assert.equal(categoryHref('기록', pages), '/categories?name=' + encodeURIComponent('기록'));
});
void test('분류의 빈 본문만 저장용 표시를 사용하며 일반 문서는 그대로 둔다', () => {
  const title = '분류:회의록';
  const stored = storedBody(title, '');
  assert.ok(stored.trim());
  assert.equal(visibleBody(title, stored), '');
  assert.equal(visibleBody(title, '본문을 작성해주세요!'), '');
  assert.equal(visibleBody(title, '사용자가 쓴 설명'), '사용자가 쓴 설명');
  assert.equal(visibleBody('회의록', '본문을 작성해주세요!'), '본문을 작성해주세요!');
  assert.equal(storedBody('회의록', ''), '');
});

void test('분류 연결 변경을 양쪽 분류의 관점으로 기록한다', () => {
  const child = { id: 1, path: '회의록', title: '분류:회의록', tags: ['분류:총학', '분류:기록'] };
  const created = membershipChanges(undefined, child);
  assert.equal(created.summary, '상위 분류 추가 · 총학, 기록');
  assert.deepEqual(
    created.events.map((e) => e.message),
    ['하위 분류 추가 · 회의록', '하위 분류 추가 · 회의록']
  );
  assert.deepEqual(membershipChanges(child, child).events, []);
  const change = membershipChanges(child, { ...child, tags: ['분류:기록'] });
  assert.equal(change.summary, '상위 분류 제거 · 총학');
  assert.deepEqual(change.events, [{ name: '총학', message: '하위 분류 제거 · 회의록' }]);
});

void test('문서 추가, 이름 변경, 삭제 시 소속 분류에 대상 이름을 남긴다', () => {
  const page = { id: 2, title: '정기회', path: '정기회', tags: ['분류:회의록'] };
  assert.equal(membershipChanges(undefined, page).events[0].message, '문서 추가 · 정기회');
  assert.equal(
    membershipChanges(page, { ...page, title: '총회' }).events[0].message,
    '이름 변경 · 정기회 → 총회'
  );
  assert.equal(
    membershipChanges(page, { ...page, path: '__trash__/정기회' }).events[0].message,
    '문서 제거 · 정기회'
  );
});
