import { remark } from 'remark';
import gfm from 'remark-gfm';

const parser = remark().use(gfm);
export function sourceTables(markdown: string) {
  const lines = markdown.split('\n');
  const tables = parser.parse(markdown).children.filter((node) => node.type === 'table');
  return tables.map((node) => {
    const { start, end } = node.position!;
    const rows = node.children.map((row) =>
      row.children.map((cell) => {
        const pos = cell.position!;
        return markdown
          .slice(pos.start.offset, pos.end.offset)
          .replace(/^\||(?<!\\)\|$/g, '')
          .trim();
      })
    );
    const width = rows[0].length;
    if (rows.some((row) => row.length > width)) return null;
    for (const row of rows) while (row.length < width) row.push('');
    return {
      rows,
      start: [start.line, start.column] as [number, number],
      end: [end.line, end.column] as [number, number],
      delimiter: lines[start.line],
    };
  });
}
export type SourceTable = NonNullable<ReturnType<typeof sourceTables>[number]>;
export function writeTable(rows: string[][], delimiter: string) {
  const lines = rows.map(
    (row) => '|' + row.map((value) => value.replace(/(?<!\\)\|/g, '\\|')).join('|') + '|'
  );
  lines.splice(1, 0, delimiter);
  return lines.join('\n');
}
