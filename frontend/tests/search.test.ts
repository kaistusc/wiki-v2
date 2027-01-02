import assert from 'node:assert/strict';
import test from 'node:test';

import { pool } from '../lib/db';
import { directoryMatcher } from '../lib/directorySearch';
import { excerpt, searchBodies, searchTerms } from '../lib/search';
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

void test('검색어는 공백으로 나누고 NUL과 빈 말을 뺀다', () => {
  assert.deepEqual(searchTerms('  기숙사   에어컨 '), ['기숙사', '에어컨']);
  assert.deepEqual(searchTerms(' \0 '), []);
  assert.deepEqual(searchTerms('기숙\0사'), ['기숙사']);
  assert.equal(searchTerms('가 '.repeat(20)).length, 10);
  assert.equal(searchTerms('가'.repeat(200))[0].length, 100);
});

void test('본문 검색은 %, _, \\를 글자로 넘기고 빈 검색어는 SQL을 부르지 않는다', async () => {
  const query = pool.query;
  const calls: unknown[][] = [];
  pool.query = (async (_sql: string, values: unknown[]) => {
    calls.push(values);
    return { rows: [{ id: 1 }] };
  }) as unknown as typeof pool.query;
  try {
    assert.deepEqual(await searchBodies(' \0 ', [1]), []);
    assert.equal(calls.length, 0);
    const found = await searchBodies('100% _ a\\b', [1]);
    assert.deepEqual(calls[0][1], ['%100\\%%', '%\\_%', '%a\\\\b%']);
    assert.deepEqual(found, [1]);
  } finally {
    pool.query = query;
  }
});

void test('발췌는 링크를 제목으로 바꾸고 번호와 볼 수 없는 문서의 제목을 남기지 않는다', () => {
  const pages = new Map([[7, { title: '학생회관', path: 'a' }]]);
  assert.equal(excerpt('<script>x</script>', ['x'], pages), '<script>x</script>');
  assert.equal(
    excerpt('[[wiki:7]] [[wiki:8]] [[wiki:9|별명]]', ['학생'], pages),
    '[[학생회관]] [[존재하지 않는 문서]] [[별명]]'
  );
  assert.doesNotMatch(excerpt('[[wiki:10|a [b] c]]', [], pages), /wiki|10/);
  for (let pad = 90; pad < 125; pad++)
    assert.doesNotMatch(
      excerpt('가'.repeat(pad) + '[[wiki:123456]]', ['가나'], pages),
      /wiki|\d|\[\[$/
    );
  assert.equal(excerpt('가'.repeat(115) + '[[wiki:7]]', [], pages), '가'.repeat(115));
});

void test('an excerpt of many open brackets does not stall the server', () => {
  const start = performance.now();
  excerpt('['.repeat(30000), ['x'], new Map());
  excerpt('[a\\'.repeat(10000), ['x'], new Map());
  assert.ok(performance.now() - start < 300);
  assert.equal(excerpt('[총학](/docs/a) 소개', ['총학'], new Map()), '총학 소개');
});

void test('발췌는 기숙사 검색 결과의 목록, 제목 문법과 링크 주소를 걷어낸다', () => {
  const source = '\\- [기숙사 추천서](https://example.org/123)\n### 관리국\n==결산==\nC# 40,000원';
  assert.equal(excerpt(source, ['기숙사'], new Map()), '기숙사 추천서 관리국 결산 C# 40,000원');
});

void test('검색어와 관계없는 URL은 빼고 주소 자체를 검색하면 보존한다', () => {
  const content = 'https://example.org/123 \\- 기숙사 추천서';
  assert.equal(excerpt(content, ['기숙사'], new Map()), '기숙사 추천서');
  assert.match(excerpt(content, ['example.org'], new Map()), /example\.org/);
});
