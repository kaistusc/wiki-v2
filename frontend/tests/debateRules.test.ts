import assert from 'node:assert/strict';
import test from 'node:test';

import {
  DEBATE_ERRORS,
  canComment,
  cleanText,
  debateHref,
  normalizeWikiPath,
  splitRefs,
  systemMessage,
} from '../lib/debateRules';

void test('cleanText', () => {
  assert.equal(cleanText('  주제  ', 100), '주제');
  assert.equal(cleanText('   ', 100), null);
  assert.equal(cleanText('a'.repeat(101), 100), null);
  assert.equal(cleanText(null, 100), null);
});

void test('canComment', () => {
  assert.equal(canComment('open'), true);
  assert.equal(canComment('paused'), false);
  assert.equal(canComment('closed'), false);
});

void test('splitRefs', () => {
  assert.deepEqual(splitRefs('#2 에 동의, #999 와 page#3 와 &#35;', 5), [
    2,
    ' 에 동의, #999 와 page#3 와 &#35;',
  ]);
  assert.deepEqual(splitRefs('위(#1)', 1), ['위(', 1, ')']);
  assert.deepEqual(splitRefs('없음', 3), ['없음']);
});

void test('systemMessage', () => {
  assert.equal(systemMessage({ type: 'status', status: 'open' }), '토론을 다시 열었습니다.');
  assert.equal(systemMessage({ type: 'status', status: 'paused' }), '토론을 일시 중지했습니다.');
  assert.equal(systemMessage({ type: 'status', status: 'closed' }), '토론을 종료했습니다.');
  assert.equal(
    systemMessage({ type: 'rename', topic: '새 주제' }, '옛 주제'),
    '주제를 "옛 주제"에서 "새 주제"(으)로 변경했습니다.'
  );
  assert.equal(
    systemMessage({ type: 'move', toPageId: 2, toTitle: '학생회관' }, '총학생회'),
    '토론을 "총학생회" 문서에서 "학생회관" 문서로 옮겼습니다.'
  );
  assert.equal(systemMessage({ type: 'hide', seq: 3 }), '#3 댓글을 숨겼습니다.');
  assert.equal(systemMessage({ type: 'unhide', seq: 3 }), '#3 댓글의 숨김을 해제했습니다.');
});

void test('debateHref', () => {
  assert.equal(
    debateHref('학생 단체/총학생회'),
    '/docs/%ED%95%99%EC%83%9D%20%EB%8B%A8%EC%B2%B4/%EC%B4%9D%ED%95%99%EC%83%9D%ED%9A%8C?mode=debate'
  );
  assert.equal(debateHref('home', 7), '/docs/home?mode=debate&thread=7');
  assert.equal(debateHref('home', 7, 3), '/docs/home?mode=debate&thread=7#c3');
});

void test('normalizeWikiPath', () => {
  assert.equal(normalizeWikiPath(' 학생 단체/총학생회 '), '학생 단체/총학생회');
  assert.equal(normalizeWikiPath('/docs/%ED%95%99%EC%83%9D%ED%9A%8C%EA%B4%80'), '학생회관');
  assert.equal(normalizeWikiPath('/home'), 'home');
  assert.equal(normalizeWikiPath('100%'), '100%');
  assert.equal(normalizeWikiPath('  '), null);
});

void test('debateHref carries an error code for the notice', () => {
  assert.equal(
    debateHref('home', 7, undefined, 'move'),
    '/docs/home?mode=debate&thread=7&error=move'
  );
  assert.equal(
    debateHref('home', undefined, undefined, 'login'),
    '/docs/home?mode=debate&error=login'
  );
  for (const code of ['input', 'login', 'move', 'move-denied']) assert.ok(DEBATE_ERRORS[code]);
});
