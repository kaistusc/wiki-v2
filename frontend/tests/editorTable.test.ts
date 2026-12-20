import assert from 'node:assert/strict';
import test from 'node:test';

import { correctCellCaret, tableRows, tableKey } from '../lib/editorTable';

void test('빈 셀에는 공백을 넣지 않고 헤더와 본문을 오간다', () => {
  const source = tableRows(3, 2);
  assert.equal(source, '||||\n|---|---|---|\n||||');
  const lines = source.split('\n');
  assert.deepEqual(tableKey(lines, 0, 1, 'Tab', false), { row: 0, column: 2 });
  assert.deepEqual(tableKey(lines, 0, 3, 'Tab', false), { row: 2, column: 1 });
  assert.deepEqual(tableKey(lines, 2, 1, 'Tab', true), { row: 0, column: 3 });
});
void test('셀의 띄어쓰기와 이스케이프한 구분자를 유지하고 새 행을 만든다', () => {
  const lines = ['|소속 학과|성명|', '|---|---|', '|A\\|B|홍 길동|'];
  assert.deepEqual(tableKey(lines, 2, 1, 'Tab', false), { row: 2, column: lines[2].length - 1 });
  assert.deepEqual(tableKey(lines, 2, 3, 'Enter', false), { row: 3, column: 1, insert: '\n|||' });
  assert.equal(tableKey(['|일반 문장|'], 0, 1, 'Enter', false), undefined);
});

void test('한글 조합이 끝나고 오른쪽 구분자 직후로 커서가 튄 경우만 복구한다', () => {
  assert.equal(correctCellCaret('|', '|다음|', '|학|다음|', 3), 2);
  assert.equal(correctCellCaret('|앞|', ' |', '|앞|학생회 |', 8), 6);
  assert.equal(correctCellCaret('|', '|다음|', '|학|다음|', 2), undefined);
  assert.equal(correctCellCaret('|', '|다음|', '|학|다음|', 4), undefined);
  assert.equal(correctCellCaret('|', '|다음|', '|학|수정|', 3), undefined);
});
