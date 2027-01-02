import assert from 'node:assert/strict';
import test from 'node:test';

import { legacyArchiveName } from '../lib/legacyWiki';

void test('과거 파일 주소와 축소판은 원본 파일명과 교체 시각을 함께 보존한다', () => {
  const archive = ['archive', '0', '0a', '20200101000000!로고.png'];
  assert.equal(legacyArchiveName(archive), archive[3]);
  assert.equal(legacyArchiveName(['thumb', ...archive, '120px-logo.png']), archive[3]);
  assert.equal(legacyArchiveName([...archive, 'other']), null);
  assert.equal(legacyArchiveName(['archive', '0', '0a', '로고.png']), null);
  assert.equal(legacyArchiveName(['0', '0a', '로고.png']), null);
});
