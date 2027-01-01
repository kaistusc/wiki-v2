import assert from 'node:assert/strict';
import test from 'node:test';

import { importedMode } from '../lib/importedPage';

test('가져온 자료 표시는 전용 스위치로만 켜진다', () => {
  const before = process.env.WIKI_MEDIAWIKI_COMPAT;
  delete process.env.WIKI_MEDIAWIKI_COMPAT;
  assert.equal(importedMode(), false);
  process.env.WIKI_MEDIAWIKI_COMPAT = '1';
  assert.equal(importedMode(), true);
  if (before === undefined) delete process.env.WIKI_MEDIAWIKI_COMPAT;
  else process.env.WIKI_MEDIAWIKI_COMPAT = before;
});
