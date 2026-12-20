import assert from 'node:assert/strict';
import test from 'node:test';

import { tableGrid, changeMerge, rectangle } from '../lib/tableMerge';
import { sourceTables, writeTable } from '../lib/tableSource';

const rows = [
  ['층', '가', '나', '다'],
  ['2층', '[[울림홀]]', '>', '책다방'],
  ['1층', '^', '^', '피아노실'],
];
void test('2행 2열 병합과 해제', () => {
  const grid = tableGrid(rows);
  assert.equal(grid[1][1], grid[2][2]);
  assert.deepEqual(grid[1][1], { row: 1, col: 1, width: 2, height: 2 });
  const plain = changeMerge(rows, grid[1][1], true);
  assert.deepEqual(plain[2], ['1층', '', '', '피아노실']);
  assert.deepEqual(changeMerge(plain, grid[1][1]), rows);
  assert.equal(rectangle(grid, grid[0][0], grid[1][1]), null);
  assert.equal(rectangle(grid, grid[2][0], grid[2][3]), null);
});
void test('불완전한 세로 병합은 인접 셀 내용을 덮지 않는다', () => {
  const grid = tableGrid([
    ['a', 'b'],
    ['내용', '>'],
    ['^', '보존'],
  ]);
  assert.equal(grid[1][0].height, 1);
  assert.equal(grid[2][0].row, 2);
});
void test('표 원문 교체 시 정렬과 링크, 주변 문단 보존', () => {
  const source = '소개\n\n|층|시설|\n|:---|---:|\n|2층|[[울림홀:홀]]|\n|1층|^|\n\n끝';
  const t = sourceTables(source)[0]!;
  assert.deepEqual(t.start, [3, 1]);
  assert.deepEqual(t.end, [6, 7]);
  assert.equal(writeTable(t.rows, t.delimiter), source.split('\n\n')[1]);
});
