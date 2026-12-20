import { isDocumentItem } from './documentLink';
import { parseNavbox } from './navbox';
import { readDesign, serializeDesign, type Design } from './visualTemplate';

export function editableTemplate(body: string): { design?: Design; error?: string } {
  const visual = readDesign(body);
  if (visual) return { design: visual };
  if (body.trimStart().startsWith('```wiki-template-v1'))
    return { error: '틀 구성 원문의 형식을 확인하세요.' };
  const nav = parseNavbox(body, [], true);
  if (nav.design) {
    for (const field of nav.design.fields) {
      if (!field.hideLabel) continue;
      const links = field.body.split(/\s+·\s+/);
      if (links.every(isDocumentItem)) {
        field.documentList = true;
        field.body = links.join('\n');
      }
    }
    return nav;
  }
  if (nav.error) return nav;
  return {
    design: {
      type: '자유 서식',
      description: '',
      position: '전체 너비',
      fields: [
        {
          id: 'content',
          kind: '본문',
          label: '내용',
          body,
          fixed: true,
          required: false,
          hide: true,
        },
      ],
    },
  };
}

// Preserve Markdown when the visual fields still fit the original syntax.
export function templateSource(body: string, design: Design) {
  const original = editableTemplate(body).design;
  const fallback = () => serializeDesign(design);
  if (!original || readDesign(body)) return fallback();
  if (JSON.stringify(original) === JSON.stringify(design)) return body;
  if (design.description || design.dark || design.position !== '전체 너비') return fallback();
  const [first, ...rows] = design.fields;
  if (!first || design.fields.some((f) => !f.fixed || f.required || !f.hide)) return fallback();
  if (design.type === '자유 서식') {
    return !rows.length && first.kind === '본문' && first.label === '내용'
      ? first.body
      : fallback();
  }
  if (
    first.kind !== '제목' ||
    first.label !== '제목' ||
    !first.body.trim() ||
    first.body.includes('\n')
  )
    return fallback();
  const lines = [':::둘러보기', '제목: ' + first.body, ''];
  for (const [i, f] of rows.entries()) {
    const depth = f.depth ?? 0;
    const group = (rows[i + 1]?.depth ?? 0) > depth;
    if (
      f.kind !== '일반 항목' ||
      f.label.includes('\n') ||
      (!f.documentList && f.body.includes('\n'))
    )
      return fallback();
    const prefix = '  '.repeat(depth);
    if (!f.hideLabel) lines.push(prefix + '- ' + f.label);
    if (group && (f.body || f.hideLabel)) return fallback();
    if (!group) {
      if (!f.body.trim()) return fallback();
      lines.push(
        prefix +
          (f.hideLabel ? '' : '  ') +
          '- ' +
          (f.documentList ? f.body.split('\n').join(' · ') : f.body)
      );
    }
  }
  const source = [...lines, ':::'].join('\n');
  return parseNavbox(source).design ? source : fallback();
}
