import { remark } from 'remark';
import gfm from 'remark-gfm';
import html from 'remark-html';

import { isDocumentItem } from './documentLink';
import { parameters } from './templateSyntax';
import { escapeHtml } from './escapeHtml';

export const kinds = ['제목', '부제목', '이미지', '구역 제목', '일반 항목', '본문'] as const;
export const positions = ['전체 너비', '오른쪽'] as const;
export const types = ['정보상자', '안내상자', '둘러보기', '자유 서식'] as const;
export type Field = {
  depth?: number;
  hideLabel?: boolean;
  documentList?: boolean;
  id: string;
  kind: (typeof kinds)[number];
  label: string;
  body: string;
  fixed: boolean;
  required: boolean;
  hide: boolean;
};
export type Design = {
  description: string;
  type: (typeof types)[number];
  position: (typeof positions)[number];
  dark?: boolean;
  fields: Field[];
};
// Rows stay in display order. A group owns the following rows up to the next peer.
export function outline(fields: Field[]) {
  const path: Field[] = [];
  return fields.map((f, i) => {
    const depth = f.depth ?? 0;
    path.length = depth;
    path.push(f);
    return { path: [...path], depth, group: (fields[i + 1]?.depth ?? 0) > depth };
  });
}
export function subtreeEnd(fields: Field[], index: number) {
  let end = index + 1;
  while (end < fields.length && (fields[end].depth ?? 0) > (fields[index].depth ?? 0)) end++;
  return end;
}
export function moveBranch(fields: Field[], from: number, to: number) {
  if (from === to || !fields[from] || !fields[to]) return fields;
  const depth = fields[from].depth ?? 0;
  if ((fields[to].depth ?? 0) !== depth) return fields;
  const start = Math.min(from, to),
    last = Math.max(from, to);
  if (fields.slice(start, last).some((f) => (f.depth ?? 0) < depth)) return fields;
  const mid = subtreeEnd(fields, start),
    end = subtreeEnd(fields, last);
  return [
    ...fields.slice(0, start),
    ...(from < to
      ? [...fields.slice(mid, end), ...fields.slice(start, mid)]
      : [...fields.slice(last, end), ...fields.slice(start, last)]),
    ...fields.slice(end),
  ];
}
export type Values = Record<string, string>;
const marker = '```wiki-template-v1\n';
export function serializeDesign(design: Design) {
  return marker + JSON.stringify(design, null, 2) + '\n```';
}
export function readDesign(source?: string): Design | undefined {
  const text = source?.trim();
  if (!text?.startsWith(marker) || !text.endsWith('\n```')) return;
  try {
    const d: Omit<Design, 'position'> & { position: Design['position'] | '왼쪽' | '가운데' } =
      JSON.parse(text.slice(marker.length, -4));
    // Normalize older placements and discard per-template styling on read.
    const position =
      d.position === '왼쪽' ? '오른쪽' : d.position === '가운데' ? '전체 너비' : d.position;
    if (
      !types.includes(d.type) ||
      !positions.includes(position) ||
      typeof d.description !== 'string'
    )
      return;
    if (
      !Array.isArray(d.fields) ||
      !d.fields.every(
        (f) =>
          typeof f.id === 'string' &&
          /^[a-zA-Z0-9-]+$/.test(f.id) &&
          kinds.includes(f.kind) &&
          typeof f.label === 'string' &&
          typeof f.body === 'string' &&
          [f.required, f.hide, f.fixed].every((v) => typeof v === 'boolean')
      ) ||
      new Set(d.fields.map((f) => f.id)).size !== d.fields.length
    )
      return;
    for (const [i, f] of d.fields.entries()) {
      const level = f.depth ?? 0,
        prev = d.fields[i - 1];
      if (
        !Number.isSafeInteger(level) ||
        level < 0 ||
        (level > 0 &&
          (!prev ||
            prev.kind !== '일반 항목' ||
            f.kind !== '일반 항목' ||
            level > (prev.depth ?? 0) + 1))
      )
        return;
    }
    return {
      type: d.type,
      description: d.description,
      position,
      fields: d.fields,
      ...(d.dark === true && d.fields.some((f) => f.depth) ? { dark: true } : {}),
    };
  } catch {
    return;
  }
}

// Keep Markdown tables, line breaks and nested calls out of the outer call's delimiter grammar.
export function visualCall(title: string, values: Values) {
  const bytes = new TextEncoder().encode(JSON.stringify(values));
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return '{{' + title.slice(2) + '|@v1=' + btoa(binary) + '}}';
}
export function readValues(args: Map<string, string>): Values {
  const encoded = args.get('@v1');
  if (!encoded)
    return Object.fromEntries(Array.from(args, ([name, value]) => ['param:' + name, value]));
  try {
    const data = JSON.parse(
      new TextDecoder().decode(Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0)))
    );
    if (
      data &&
      typeof data === 'object' &&
      !Array.isArray(data) &&
      Object.values(data).every((v) => typeof v === 'string')
    )
      return data;
  } catch {
    /* Preserve invalid calls as empty values. */
  }
  return {};
}
const processor = remark().use(gfm).use(html, { sanitize: true });
function richText(source: string, prefix: string) {
  // Only restore the two inline styles emitted by the editor after Markdown sanitization.
  const safe = source
    .replace(/<u>([^<>\n]+)<\/u>/gi, 'WIKIUNDERSTART$1WIKIUNDEREND')
    .replace(
      /<span style="color:\s*(#[a-f0-9]{6});?">([^<>\n]+)<\/span>/gi,
      'WIKICOLOR$1START$2WIKICOLOREND'
    );
  return processor
    .processSync(safe)
    .toString()
    .replace(/<[^>]*>|[^<]+/g, (part) => {
      if (part.startsWith('<')) {
        return part.replace(
          /(id="|href="#|aria-describedby=")(?:user-content-)*((?:fn-|fnref-|footnote-label)[^"]*)"/g,
          (_, attribute, id) => attribute + prefix + '-' + id + '"'
        );
      }
      return part
        .replace(/WIKIUNDERSTART([^<>\n]+?)WIKIUNDEREND/g, '<u>$1</u>')
        .replace(
          /WIKICOLOR(#[a-f0-9]{6})START([^<>\n]+?)WIKICOLOREND/gi,
          '<span style="color:$1">$2</span>'
        );
    });
}
export function labelText(source: string) {
  if (!/[\[<>*_~`]/.test(source)) return source;
  type LabelNode = { type: string; value?: string; alt?: string | null; children?: LabelNode[] };
  function text(node: LabelNode): string {
    if (node.type === 'html') return '';
    return node.value ?? node.alt ?? node.children?.map(text).join('') ?? '';
  }
  return text(processor.parse(source));
}
function renderLabel(field: Field, prefix: string) {
  const html = richText(field.label, prefix + '-label-' + field.id).trim();
  return html.startsWith('<p>') && html.endsWith('</p>') && !html.includes('</p>\n')
    ? html.slice(3, -4)
    : html;
}
// Named parameters are distinct from the stable IDs used for whole-field overrides.
export function designParameters(design: Design) {
  const result = new Map<string, string | undefined>();
  for (const f of design.fields) {
    for (const text of [f.label, f.body]) {
      for (const [key, fallback] of parameters(text)) {
        if (key && !result.has(key)) result.set(key, fallback);
      }
    }
  }
  return result;
}
export function resolveFields(design: Design, values: Values, preview = false) {
  const fill = (text: string) =>
    text.replace(/\{\{\{([^{}|]+)(?:\|([^{}]*))?\}\}\}/g, (_, key: string, fallback?: string) => {
      const name = key.trim();
      return values['param:' + name] || fallback || (preview ? '〈' + name + '〉' : '');
    });
  return design.fields.map((f) => ({ ...f, label: fill(f.label), body: fill(f.body) }));
}
export function renderDesign(d: Design, values: Values = {}, prefix = 'sample', preview = false) {
  const fields = resolveFields(d, values, preview);
  const tree = outline(fields);
  const grouped =
    d.type === '둘러보기' || tree.some((row) => row.group || row.path.some((f) => f.hideLabel));
  const rows: string[] = [];
  const pending: { path: Field[]; body: string }[] = [];
  function flush() {
    if (!pending.length) return;
    const columns = pending.reduce((n, row) => Math.max(n, row.path.length), 1) + 1;
    const spans = new Map<Field, number>();
    for (const row of pending) for (const f of row.path) spans.set(f, (spans.get(f) ?? 0) + 1);
    const body = pending
      .map(({ path, body }) => {
        const cells = path
          .map((f) => {
            const span = spans.get(f);
            if (!span) return '';
            spans.delete(f);
            return '<th rowspan="' + span + '">' + renderLabel(f, prefix) + '</th>';
          })
          .join('');
        return (
          '<tr>' + cells + '<td colspan="' + (columns - path.length) + '">' + body + '</td></tr>'
        );
      })
      .join('');
    rows.push('<div class="vt-row vt-tree"><table><tbody>' + body + '</tbody></table></div>');
    pending.length = 0;
  }
  fields.forEach((f, i) => {
    const { group, path } = tree[i];
    if (f.kind !== '일반 항목') flush();
    const override = !f.fixed && Object.hasOwn(values, f.id) ? values[f.id] : undefined;
    const value = f.documentList ? (override ?? f.body) : override || f.body;
    if (!value.trim() && ((group && !f.required) || (f.hide && !preview))) return;

    const content = f.documentList ? value.split('\n').filter(isDocumentItem).join(' · ') : value;
    const body = content.trim()
      ? richText(content, prefix + '-' + i)
      : preview
        ? '<small>' + escapeHtml(labelText(f.label)) + ' 입력</small>'
        : '';
    if (grouped && f.kind === '일반 항목') {
      pending.push({ path: path.filter((node) => !node.hideLabel), body });
      return;
    }
    rows.push(
      '<div class="vt-row vt-kind-' +
        kinds.indexOf(f.kind) +
        '">' +
        (f.kind === '일반 항목'
          ? '<div class="vt-label">' + renderLabel(f, prefix) + '</div>'
          : '') +
        '<div>' +
        body +
        '</div></div>'
    );
  });
  flush();
  const layout = d.position === '오른쪽' ? 'vt-side' : 'vt-full';
  const tone = (d.type === '둘러보기' ? ' vt-nav' : '') + (grouped && d.dark ? ' vt-dark' : '');
  return '<div class="vt-box ' + layout + tone + '">' + rows.join('') + '</div>';
}
