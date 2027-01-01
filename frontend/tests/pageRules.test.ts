import assert from 'node:assert/strict';
import test from 'node:test';

import { calculatePermissions, protectedAccess } from '../lib/pageRules';

const rule = (match: string, path: string, roles: string[], deny = false) => ({
  match,
  path,
  roles,
  deny,
  locales: ['en'],
});
const closed = ['학부총학생회:', '프로젝트:', '미디어위키:', '모듈:'];
const member = {
  id: 1,
  name: '회원',
  permissions: ['read:pages', 'write:pages'],
  page_rules: [
    rule('START', '', ['read:pages', 'write:pages']),
    ...closed.map((p) => rule('START', p, ['write:pages'], true)),
  ],
};
const officer = {
  id: 2,
  name: 'Officer',
  permissions: ['write:pages', 'manage:pages'],
  page_rules: [rule('REGEX', '^학부총학생회:', ['write:pages', 'manage:pages'])],
};

void test('회원은 일반 문서와 틀만 편집한다', () => {
  for (const path of ['kaist', '틀:목차', '학부-총학생회'])
    assert.equal(calculatePermissions([member], path).canEdit, true, path);
  for (const path of closed)
    assert.equal(calculatePermissions([member], path + '문서').canEdit, false, path);
  const access = calculatePermissions([member], 'kaist');
  assert.deepEqual([access.canMove, access.canDelete], [false, false]);
});
void test('회원이면서 Officer이면 학부총학생회 문서를 편집하고 옮긴다', () => {
  const access = calculatePermissions([member, officer], '학부총학생회:학생회칙');
  assert.deepEqual([access.canEdit, access.canMove, access.canDelete], [true, true, false]);
  assert.equal(calculatePermissions([member, officer], '프로젝트:대문').canEdit, false);
  assert.equal(calculatePermissions([member, officer], 'kaist').canMove, false);
});
void test('이전한 보호 문서는 Officer도 편집할 수 없다', () => {
  assert.equal(protectedAccess([member, officer], '학부총학생회:학생회칙', []).canEdit, false);
});
