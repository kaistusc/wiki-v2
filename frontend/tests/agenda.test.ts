import assert from 'node:assert/strict';
import test from 'node:test';

import { findDocumentConflict } from '../lib/documentConflict';
import { childSlug } from '../lib/parseMarkdown';

const host = {
  title: '학부총학생회:2019 제4차 중앙운영위원회/안건지',
  path: '학부총학생회:2019-제4차-중앙운영위원회/안건지',
};

test('하위 문서 제목은 상위 문서 아래의 주소가 된다', () => {
  assert.equal(childSlug(host.title + '/심의안건1', host.path), '심의안건1');
  assert.equal(childSlug(host.title + '/심의안건 1', host.path), '심의안건-1');
  assert.equal(childSlug('심의안건1', host.path), '심의안건1');
  assert.equal(childSlug('예산/결산', '학생회'), '예산결산');
  assert.equal(childSlug('예산/결산', ''), '예산결산');
  const existing = { id: 1, title: '다른 제목', path: host.path + '/심의안건1' };
  assert.equal(findDocumentConflict([existing], host.title + '/심의안건1', host.path)?.id, 1);
});
