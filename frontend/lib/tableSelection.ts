import { rectangle, tableGrid } from './tableMerge';
import { sourceTables, type SourceTable } from './tableSource';

export type TableSelection = {
  source: SourceTable;
  row: number;
  col: number;
  endRow: number;
  endCol: number;
};

export function installTableSelection(
  host: HTMLElement,
  markdown: () => string,
  open: (selection: TableSelection) => void
) {
  let cancel: (() => void) | undefined;
  function start(event: PointerEvent) {
    if (!event.isPrimary || event.button !== 0 || !(event.target instanceof Element)) return;
    const first = event.target.closest<HTMLTableCellElement>(
      '.toastui-editor-md-preview :is(td,th)'
    );
    const table = first?.closest('table');
    if (!first || !table || event.target.closest('button,input')) return;
    const tables = Array.from(host.querySelectorAll('.toastui-editor-md-preview table'));
    const text = markdown();
    const sources = sourceTables(text);
    const source = sources[tables.indexOf(table)];
    if (
      tables.length !== sources.length ||
      !source ||
      source.rows.length !== table.rows.length ||
      source.rows.some((line, i) => line.length !== table.rows[i].cells.length)
    )
      return;
    cancel?.();
    // Keep native text selection and drag auto-scroll out of the preview.
    event.preventDefault();
    const grid = tableGrid(source.rows);
    const row = (first.parentElement as HTMLTableRowElement).rowIndex;
    const col = first.cellIndex;
    const link = event.target.closest('a');
    let last = first;
    let endRow = row,
      endCol = col;
    const id = event.pointerId;
    const cells = Array.from(table.rows, (r) => Array.from(r.cells));
    function clear() {
      cells.forEach((line) => line.forEach((cell) => cell.removeAttribute('data-selected')));
      host.removeEventListener('scroll', blockSync, true);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', clear);
      window.removeEventListener('blur', clear);
      first?.removeEventListener('dragstart', stop);
      cancel = undefined;
    }
    function blockSync(e: Event) {
      e.stopPropagation();
    }
    function stop(e: Event) {
      e.preventDefault();
    }
    function move(e: PointerEvent) {
      if (e.pointerId !== id) return;
      const cell = document
        .elementFromPoint(e.clientX, e.clientY)
        ?.closest<HTMLTableCellElement>('td,th');
      if (!cell || cell.closest('table') !== table) {
        cells.forEach((line) => line.forEach((c) => c.removeAttribute('data-selected')));
        return false;
      }
      if (cell === last && (cell === first || cell.hasAttribute('data-selected'))) return true;
      last = cell;
      endRow = (cell.parentElement as HTMLTableRowElement).rowIndex;
      endCol = cell.cellIndex;
      const area = rectangle(grid, grid[row][col], grid[endRow][endCol]);
      cells.forEach((line, r) =>
        line.forEach((c, i) => {
          c.toggleAttribute(
            'data-selected',
            area
              ? r >= area.row &&
                  r < area.row + area.height &&
                  i >= area.col &&
                  i < area.col + area.width
              : c === first || c === last
          );
        })
      );
      return true;
    }
    function finish(e: PointerEvent) {
      if (e.pointerId !== id) return;
      const inside = move(e);
      clear();
      if (!inside) return;
      if ((link && first === last) || !table?.isConnected || markdown() !== text) return;
      open({ source: source!, row, col, endRow, endCol });
    }
    cancel = clear;
    host.addEventListener('scroll', blockSync, true);
    first.addEventListener('dragstart', stop);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', clear);
    window.addEventListener('blur', clear);
  }
  host.addEventListener('pointerdown', start);
  return () => {
    cancel?.();
    host.removeEventListener('pointerdown', start);
  };
}
