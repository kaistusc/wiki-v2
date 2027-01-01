import assert from 'node:assert/strict';
import test from 'node:test';

import { headingNumbers } from '../lib/headingNumbers';

void test('목차 번호는 기존 위키처럼 실제 중첩 깊이로 매긴다', () => {
  assert.deepEqual(headingNumbers([2, 4, 4, 2, 3, 4, 4, 3, 4]), [
    '1', '1.1', '1.2', '2', '2.1', '2.1.1', '2.1.2', '2.2', '2.2.1',
  ]);
  assert.deepEqual(headingNumbers([3, 3, 3]), ['1', '2', '3']);
  assert.deepEqual(headingNumbers([1, 2, 2, 1, 2]), ['1', '1.1', '1.2', '2', '2.1']);
  assert.deepEqual(headingNumbers([3, 2, 3]), ['1', '2', '2.1']);
  assert.deepEqual(headingNumbers([2, 4, 3]), ['1', '1.1', '1.2']);
  assert.deepEqual(headingNumbers([]), []);
});
