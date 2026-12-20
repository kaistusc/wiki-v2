'use client';
import { useEffect, useRef, useState } from 'react';

import { tableGrid, rectangle, changeMerge } from '@/lib/tableMerge';
import type { TableSelection } from '@/lib/tableSelection';
import { writeTable } from '@/lib/tableSource';

export default function TableEditDialog({
  source,
  row,
  col,
  endRow,
  endCol,
  close,
}: TableSelection & {
  close: (markdown?: string) => void;
}) {
  const pointer = useRef<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [rows, setRows] = useState(source.rows);
  const [anchor, setAnchor] = useState([row, col]);
  const [end, setEnd] = useState([endRow, endCol]);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const grid = tableGrid(rows);
  const first = grid[anchor[0]][anchor[1]];
  const last = grid[end[0]][end[1]];
  const area = rectangle(grid, first, last);
  const single = first === last;
  function choose(r: number, c: number, extend: boolean) {
    if (!extend) setAnchor([r, c]);
    setEnd([r, c]);
  }
  function merge(split: boolean) {
    if (!area) return;
    setRows(changeMerge(rows, area, split));
    choose(area.row, area.col, false);
  }
  return (
    <dialog
      ref={dialog}
      onCancel={() => close()}
      className="vt-ui wiki-table-dialog m-auto bg-white shadow-xl backdrop:bg-black/40"
    >
      <header className="vt-bar">
        <h2>표 편집</h2>
        <button type="button" onClick={() => close()}>
          취소
        </button>
      </header>
      <p>셀을 눌러 내용을 수정하세요. 병합할 영역은 드래그해서 선택하세요.</p>
      <div className="vt-tools">
        <button type="button" disabled={!area || single} onClick={() => merge(false)}>
          셀 병합
        </button>
        <button
          type="button"
          disabled={!single || first.width * first.height === 1}
          onClick={() => merge(true)}
        >
          병합 해제
        </button>
        <span role="status" className="wiki-table-status">
          {!area
            ? '제목 행과 본문은 따로 선택하고, 이미 합친 셀은 전체를 포함하세요.'
            : single
              ? first.row + 1 + '행 ' + (first.col + 1) + '열'
              : area.height + '행 × ' + area.width + '열 · 내용을 왼쪽 위 셀에 모읍니다.'}
        </span>
      </div>
      <div className="wiki-table-scroll">
        <table>
          <tbody>
            {grid.map((line, r) => (
              <tr key={r}>
                {line.map(({ row, col, width, height }, c) => {
                  if (row !== r || col !== c) return null;
                  const selected = area
                    ? r >= area.row &&
                      r < area.row + area.height &&
                      c >= area.col &&
                      c < area.col + area.width
                    : line[c] === first || line[c] === last;
                  return (
                    <td key={c} rowSpan={height} colSpan={width}>
                      <button
                        type="button"
                        aria-pressed={selected}
                        aria-label={r + 1 + '행 ' + (c + 1) + '열 ' + rows[r][c]}
                        data-row={r}
                        data-col={c}
                        onPointerDown={(e) => {
                          if (e.button !== 0 || !e.isPrimary) return;
                          e.preventDefault();
                          pointer.current = e.pointerId;
                          e.currentTarget.setPointerCapture(e.pointerId);
                          choose(r, c, e.shiftKey);
                        }}
                        onPointerMove={(e) => {
                          if (pointer.current !== e.pointerId || e.buttons !== 1) return;
                          const target = document
                            .elementFromPoint(e.clientX, e.clientY)
                            ?.closest<HTMLElement>('button[data-row]');
                          if (!target || !dialog.current?.contains(target)) return;
                          const nextRow = Number(target.dataset.row),
                            nextCol = Number(target.dataset.col);
                          if (nextRow !== end[0] || nextCol !== end[1])
                            choose(nextRow, nextCol, true);
                        }}
                        onLostPointerCapture={() => {
                          pointer.current = null;
                        }}
                        onClick={(e) => {
                          if (e.detail === 0) choose(r, c, e.shiftKey);
                        }}
                      >
                        {rows[r][c] || '　'}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <label className="block my-3">
        셀 내용
        <input
          disabled={!single}
          placeholder={single ? '' : '여러 셀 선택 중'}
          value={single ? rows[first.row][first.col] : ''}
          onChange={(e) => {
            const next = rows.map((line) => line.slice());
            next[first.row][first.col] = e.target.value;
            setRows(next);
          }}
        />
      </label>
      <footer className="vt-bar">
        <small>마크다운에서 &gt;는 왼쪽 셀, ^는 위쪽 셀과 병합합니다.</small>
        <button
          className="vt-primary"
          type="button"
          onClick={() => close(writeTable(rows, source.delimiter))}
        >
          적용
        </button>
      </footer>
    </dialog>
  );
}
