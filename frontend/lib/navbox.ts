import { documentLink, parseReference } from './documentLink';
import type { TemplatePage } from './templateSyntax';
import type { Design, Field } from './visualTemplate';

export function parseNavbox(
  source = '',
  pages: (TemplatePage & { id?: number })[] = [],
  editing = false
): { design?: Design; error?: string } {
  const lines = source.trim().split(/\r?\n/);
  if (lines[0]?.trim() !== ':::둘러보기') return {};
  if (lines.pop()?.trim() !== ':::') return { error: '마지막 줄에 :::를 입력하세요.' };
  const title = lines[1]?.match(/^제목\s*:\s*(.+)$/)?.[1].trim();
  if (!title) return { error: '두 번째 줄에 제목: 조직도 형식으로 제목을 입력하세요.' };
  const rows: { depth: number; text: string; line: number }[] = [];
  for (let i = 2; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    const match = /^( *)-\s+(.+)$/.exec(lines[i]);
    if (!match || match[1].length % 2 || !match[2].trim())
      return {
        error: i + 1 + '행을 확인하세요. 단계마다 공백 두 칸을 넣고 - 뒤에 내용을 적으세요.',
      };
    const depth = match[1].length / 2;
    if (depth > (rows.at(-1)?.depth ?? -1) + 1)
      return { error: i + 1 + '행에서 단계를 건너뛰었습니다.' };
    rows.push({ depth, text: match[2].trim(), line: i + 1 });
  }
  if (!rows.length) return { error: '묶음과 내용을 입력하세요.' };
  const byId = new Map(pages.map((p) => [p.id, p]));
  const titles = new Map(pages.map((p) => [p.title.normalize(), p]));
  const link = (s: string) =>
    editing
      ? s
      : s.replace(/\[\[([^\]\n]+)\]\]/g, (_, token: string) => {
          const saved = /^(wiki|missing):([^|]+)(?:\|(.*))?$/.exec(token);
          if (saved) {
            const [id, ...rest] = saved[2].split('#');
            const page = saved[1] === 'wiki' ? byId.get(Number(id)) : undefined;
            const title =
              page?.title ?? (saved[1] === 'wiki' ? saved[3] || '존재하지 않는 문서' : saved[2]);
            return documentLink(title, saved[3] ?? '', page?.path, rest.join('#'));
          }
          const { title, label } = parseReference(token, titles);
          return documentLink(title, label);
        });
  const base = { fixed: true, required: false, hide: true };
  const fields: Field[] = [
    { ...base, id: 'heading', kind: '제목', label: '제목', body: link(title) },
  ];
  for (const [i, row] of rows.entries()) {
    const group = (rows[i + 1]?.depth ?? 0) > row.depth;
    if (!group && !row.depth)
      return { error: row.line + '행 묶음 아래에 내용을 두 칸 들여쓰세요.' };
    fields.push({
      ...base,
      id: 'row-' + i,
      kind: '일반 항목',
      depth: row.depth,
      label: group ? link(row.text) : '내용',
      hideLabel: !group,
      body: group ? '' : link(row.text),
    });
  }
  return { design: { type: '둘러보기', position: '전체 너비', description: '', fields } };
}
