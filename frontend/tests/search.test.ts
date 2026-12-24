import assert from 'node:assert/strict';
import test from 'node:test';

import { directoryMatcher } from '../lib/directorySearch';
import { analyzeWantedPages } from '../lib/wantedPages';

void test('문서 검색은 모든 단어, 정확한 문구, 제외어와 제목 조건을 함께 적용한다', () => {
  const matches = directoryMatcher({
    q: '운영 kaist',
    title: '회의',
    phrase: '예산 심의',
    without: '초안,폐기',
  });
  assert.ok(matches('중앙운영위원회 회의록'.normalize('NFD'), 'KAIST', '예산 심의 결과'));
  assert.ok(!matches('운영 회의', 'KAIST', '예산 재심의'));
  assert.ok(!matches('운영 회의', 'KAIST', '예산 심의 초안'));
  assert.ok(!matches('운영', 'KAIST', '회의 예산 심의'));
  assert.ok(!matches('운영 회의', '', '예산 심의'));
});
void test('누락 참조는 동일 제목의 다른 경로를 구분하고 중복과 예시를 건너뛴다', () => {
  const result = analyzeWantedPages([
    { title: '보고', path: 'a/보고', content: '[[missing:예산]] [[예산]] {{회의}} `[[예시]]`' },
    {
      title: '보고',
      path: 'b/보고',
      content: '[예산](/write?title=예산) {{문서목록}} [[분류:안건]]',
    },
  ]);
  assert.deepEqual(
    result.missingLinks.map((i) => i.name),
    ['예산']
  );
  assert.deepEqual(
    result.missingLinks[0].refs.map((p) => p.path),
    ['a/보고', 'b/보고']
  );
  assert.deepEqual(
    result.missingTemplates.map((i) => i.name),
    ['틀:회의']
  );
});
