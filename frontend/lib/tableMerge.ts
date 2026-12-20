export type Cell = { row: number; col: number; height: number; width: number };

// A vertical merge must cover the whole width of the cell above it.
export function tableGrid(rows: string[][], headerRows = 1) {
  const grid: Cell[][] = [];
  rows.forEach((values, row) => {
    const line: Cell[] = [];
    grid.push(line);
    for (let col = 0; col < values.length; col++) {
      const above = grid[row - 1]?.[col];
      if (
        row !== headerRows &&
        values[col] === '^' &&
        above?.col === col &&
        col + above.width <= values.length &&
        values.slice(col, col + above.width).every((v) => v === '^')
      ) {
        above.height++;
        for (let k = 0; k < above.width; k++) line.push(above);
        col += above.width - 1;
      } else if (values[col] === '>' && line[col - 1]?.row === row) {
        const left = line[col - 1];
        left.width++;
        line.push(left);
      } else line.push({ row, col, height: 1, width: 1 });
    }
  });
  return grid;
}

export function rectangle(grid: Cell[][], a: Cell, b: Cell) {
  const top = Math.min(a.row, b.row),
    left = Math.min(a.col, b.col);
  const bottom = Math.max(a.row + a.height, b.row + b.height);
  const right = Math.max(a.col + a.width, b.col + b.width);
  if (top === 0 && bottom > 1) return null;
  for (let r = top; r < bottom; r++)
    for (let c = left; c < right; c++) {
      const cell = grid[r]?.[c];
      if (
        !cell ||
        cell.row < top ||
        cell.col < left ||
        cell.row + cell.height > bottom ||
        cell.col + cell.width > right
      )
        return null;
    }
  return { row: top, col: left, width: right - left, height: bottom - top };
}

export function changeMerge(rows: string[][], area: Cell, split = false) {
  const result = rows.map((line) => line.slice());
  const content: string[] = [];
  for (let r = area.row; r < area.row + area.height; r++) {
    for (let c = area.col; c < area.col + area.width; c++) {
      const value = rows[r][c];
      if (value && value !== '>' && value !== '^') content.push(value);
      result[r][c] = split ? '' : r === area.row ? '>' : '^';
    }
  }
  result[area.row][area.col] = content.join(' ');
  return result;
}

export function renderMergedTables(root: HTMLElement) {
  for (const table of root.querySelectorAll<HTMLTableElement>('table')) {
    if (table.closest('.vt-tree') || !table.rows) continue;
    const rows = Array.from(table.rows, (r) => Array.from(r.cells));
    const cells = rows.flat();
    for (const cell of cells) {
      if (cell.hasAttribute('data-wiki-merge')) {
        cell.removeAttribute('rowspan');
        cell.removeAttribute('colspan');
        cell.removeAttribute('data-wiki-merge');
        cell.hidden = false;
      }
    }
    if (cells.some((c) => c.hasAttribute('rowspan') || c.hasAttribute('colspan'))) continue;
    const markers = rows.map((row) =>
      row.map((c) => (c.childElementCount ? '' : (c.textContent?.trim() ?? '')))
    );
    const grid = tableGrid(markers, table.tHead?.rows.length ?? 0);
    rows.forEach((line, r) =>
      line.forEach((cell, c) => {
        const origin = grid[r][c];
        if (origin.width === 1 && origin.height === 1) return;
        cell.setAttribute('data-wiki-merge', '');
        if (origin.row !== r || origin.col !== c) cell.hidden = true;
        else {
          if (origin.width > 1) cell.colSpan = origin.width;
          if (origin.height > 1) cell.rowSpan = origin.height;
        }
      })
    );
  }
}
