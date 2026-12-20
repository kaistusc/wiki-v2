import type Editor from '@toast-ui/editor';

export function tableRows(columns: number, rows: number) {
  const blank = '|'.repeat(columns + 1);
  return [blank, '|' + '---|'.repeat(columns), ...Array<string>(rows - 1).fill(blank)].join('\n');
}

function boundaries(line: string) {
  return Array.from(line.matchAll(/(?<!\\)\|/g), (m) => m.index);
}

export function tableKey(lines: string[], row: number, column: number, key: string, back: boolean) {
  if (!lines[row]?.startsWith('|') || !lines[row].endsWith('|')) return;
  const stops = boundaries(lines[row]);
  const count = stops.length - 1;
  if (count < 1) return;
  const sameRow = (i: number) =>
    lines[i]?.startsWith('|') && boundaries(lines[i]).length === count + 1;
  let top = row;
  while (top > 0 && sameRow(top - 1)) top--;
  if (!sameRow(top + 1) || !/^\|(?:[ \t]*:?-+:?[ \t]*\|)+$/.test(lines[top + 1])) return;
  if (key === 'Enter') {
    if (row === top || (row > top + 1 && /^\|[ |]*$/.test(lines[row]))) return;
    return { row: row + 1, column: 1, insert: '\n' + '|'.repeat(count + 1) };
  }
  const cell = stops.findIndex((pos) => pos >= column) - 1;
  if (cell < 0) return;
  let target = cell + (back ? -1 : 1);
  if (target < 0 || target >= count) {
    row += back ? -1 : 1;
    if (row === top + 1) row += back ? -1 : 1;
    if (row < top || !sameRow(row)) return;
    target = back ? count - 1 : 0;
  }
  return { row, column: boundaries(lines[row])[target + 1] };
}

export function installTableInput(editor: InstanceType<typeof Editor>, host: HTMLElement) {
  editor.addCommand('markdown', 'addTable', ({ columnCount, rowCount }) => {
    const [, end] = editor.getSelection();
    if (!Array.isArray(end)) return false;
    const line = editor.getMarkdown().split('\n')[end[0] - 1];
    const at: [number, number] = [end[0], line.length + 1];
    const prefix = line ? '\n\n' : '';
    editor.replaceSelection(prefix + tableRows(columnCount, rowCount), at, at);
    editor.setSelection([end[0] + prefix.length, 2]);
    editor.focus();
    return true;
  });
  function onKey(event: KeyboardEvent) {
    if (
      event.isComposing ||
      event.keyCode === 229 ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      (event.key !== 'Tab' && (event.key !== 'Enter' || event.shiftKey)) ||
      !(event.target instanceof Element) ||
      !event.target.closest('.toastui-editor-md-container .ProseMirror')
    )
      return;
    cancel();
    const [start, end] = editor.getSelection();
    if (!Array.isArray(start) || !Array.isArray(end) || start[0] !== end[0] || start[1] !== end[1])
      return;
    const lines = editor.getMarkdown().split('\n');
    const next = tableKey(lines, start[0] - 1, start[1] - 1, event.key, event.shiftKey);
    if (!next) return;
    event.preventDefault();
    event.stopPropagation();
    if (next.insert) {
      const at: [number, number] = [start[0], lines[start[0] - 1].length + 1];
      editor.replaceSelection(next.insert, at, at);
    }
    editor.setSelection([next.row + 1, next.column + 1]);
  }
  let composition: { line: number; suffix: string; prefix: string } | undefined;
  let frame = 0;
  function cancel() {
    cancelAnimationFrame(frame);
    composition = undefined;
  }
  function startComposition(event: CompositionEvent) {
    cancel();
    if (
      !(event.target instanceof Element) ||
      !event.target.closest('.toastui-editor-md-container .ProseMirror')
    )
      return;
    const [start, end] = editor.getSelection();
    if (!Array.isArray(start) || !Array.isArray(end) || start[0] !== end[0] || start[1] !== end[1])
      return;
    const line = editor.getMarkdown().split('\n')[start[0] - 1];
    const prefix = line.slice(0, start[1] - 1),
      suffix = line.slice(start[1] - 1);
    if (line.startsWith('|') && prefix.includes('|') && /^[ \t]*\|/.test(suffix))
      composition = { line: start[0], prefix, suffix };
  }
  function finishComposition() {
    const before = composition;
    if (!before) return;
    frame = requestAnimationFrame(() => {
      if (composition !== before) return;
      composition = undefined;
      const [start, end] = editor.getSelection();
      if (
        !Array.isArray(start) ||
        !Array.isArray(end) ||
        start[0] !== before.line ||
        end[0] !== before.line ||
        start[1] !== end[1]
      )
        return;
      const text = editor.getMarkdown().split('\n')[before.line - 1];
      const column = correctCellCaret(before.prefix, before.suffix, text, start[1] - 1);
      if (column !== undefined) editor.setSelection([before.line, column + 1]);
    });
  }
  host.addEventListener('compositionstart', startComposition, true);
  host.addEventListener('compositionend', finishComposition, true);
  host.addEventListener('pointerdown', cancel, true);
  host.addEventListener('keydown', onKey, true);
  return () => {
    cancel();
    host.removeEventListener('compositionstart', startComposition, true);
    host.removeEventListener('compositionend', finishComposition, true);
    host.removeEventListener('pointerdown', cancel, true);
    host.removeEventListener('keydown', onKey, true);
  };
}

interface TableTransaction {
  docChanged: boolean;
  removeMark(from: number, to: number, mark: unknown): TableTransaction;
  setMeta(key: string, value: unknown): TableTransaction;
}
interface TableState {
  selection: { $from: { parent: { textContent: string }; start(): number; end(): number } };
  schema: { marks: { tableCell?: unknown } };
  doc: { rangeHasMark(from: number, to: number, mark: unknown): boolean };
  tr: TableTransaction;
}

// Toast UI wraps the first typed character in a new tableCell span. Keep the
// active row in one text run so the IME can keep its composition range.
export function stableTableCells({ pmState }: import('@toast-ui/editor').PluginContext) {
  return {
    markdownPlugins: [
      () =>
        new pmState.Plugin({
          appendTransaction(
            transactions: readonly TableTransaction[],
            _: unknown,
            state: TableState
          ) {
            if (!transactions.some((t) => t.docChanged)) return null;
            const { $from } = state.selection;
            const cell = state.schema.marks.tableCell;
            if (
              !cell ||
              !$from.parent.textContent.includes('|') ||
              !state.doc.rangeHasMark($from.start(), $from.end(), cell)
            )
              return null;
            return state.tr
              .removeMark($from.start(), $from.end(), cell)
              .setMeta('editResult', [])
              .setMeta('addToHistory', false);
          },
        }),
    ],
  };
}

export function correctCellCaret(prefix: string, suffix: string, line: string, caret: number) {
  const expected = line.length - suffix.length;
  if (!line.startsWith(prefix) || !line.endsWith(suffix) || expected <= prefix.length) return;
  if (
    caret === expected + suffix.indexOf('|') + 1 &&
    /^[ \t]*\|/.test(suffix) &&
    /[가-힣ㄱ-ㅎㅏ-ㅣ]$/.test(line.slice(prefix.length, expected))
  )
    return expected;
}
