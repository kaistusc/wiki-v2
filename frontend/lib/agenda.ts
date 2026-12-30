import { parseFragment, serialize, type DefaultTreeAdapterMap } from 'parse5';

import { escapeHtml } from './escapeHtml';
import { parentPath } from './organization';
import { childSlug, slugify } from './parseMarkdown';
import type { TemplatePage } from './templateSyntax';

const projects = '### 사업1\n\n### 사업2\n\n';
const writer = (reason: string) =>
  '- **안건지작성자** 직책 이름\n- **안건상정근거** ' + reason + '\n\n';
const submitter = [
  '- **안건제출자** 소속 직책 이름',
  '- **안건제출근거** 정기보고',
  '- **안건작성자** 소속 직책 이름',
  '- **안건상정근거** 규정 이름과 조항\n\n',
].join('\n');

const forms: Record<string, string> = {
  '안건 칸': submitter + '## 배경\n\n## 논의 요청\n\n## 의결문안\n',
  '정기보고 안건 칸': submitter + '## 정기보고\n\n' + projects + '## 의결문안\n',
  '예결산 심의 안건 칸':
    writer('학생회칙의 사전심의 조항') +
    ['사업계획서', '예산안', '사업보고서', '결산']
      .map((title) => '## (20YY년도) (0분기) ' + title + '\n\n파일: \n')
      .join('\n'),
  '전학대회 보고 및 결산 안건 칸': writer('정기보고') + '## 운영보고\n\n' + projects + '## 결산\n',
  '전문기구 업무 보고 안건 칸':
    writer('학생회칙의 업무 보고 조항') +
    '## 기구 구성 현황\n\n## 예산안 및 결산\n\n## 사무실 및 시설물 보유 현황\n\n' +
    '## 사업내역 및 사업계획\n\n' +
    projects.trimEnd() +
    '\n',
  '특별기구 재인준 안건 칸':
    writer('학생회칙의 재심의 조항') +
    '## (연도) (학기) 결산\n\n## (연도) (학기) 예산안\n\n' +
    '## (연도) (학기) 활동보고서\n\n기구장 선출 및 회원 선발에 관한 내용이 포함\n\n' +
    '## (연도) (학기) 활동계획서\n\n## (연도) (학기) 회원명부\n\n' +
    '## 자치규칙\n\n최근 6개월 안에 개정했으면 주요 내용을 작성\n',
};

export const isAgendaForm = (name: string) => Object.hasOwn(forms, name);

export function agendaBody(name: string, now = new Date()) {
  if (!isAgendaForm(name)) return;
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(now);
  return '- **안건지작성일** ' + date.replaceAll('-', '.') + '\n\n' + forms[name];
}

// 작성 화면의 제목과 본문. 상위 문서나 양식이 맞지 않으면 빈 화면을 그대로 둔다.
export function agendaDraft(
  name: string,
  parent: string,
  form: unknown,
  pages: TemplatePage[],
  now?: Date
) {
  if (typeof form !== 'string') return;
  const body = agendaBody(form, now);
  const host = pages.find((p) => p.path === parent);
  if (!body || !host) return;
  // 상위 문서의 제목이 경로와 다르면 전체 제목은 버튼과 다른 주소로 저장되므로 이름만 쓴다.
  const full = host.title + '/' + name;
  return { title: childSlug(full, parent) === slugify(name) ? full : name, body };
}

type Load = (path: string) => Promise<{ render: string; content?: string } | null>;

// 같은 문서는 한 번만 읽는다.
export function once(load: Load, cache = new Map<string, ReturnType<Load>>()): Load {
  return (path) => {
    if (!cache.has(path)) cache.set(path, load(path));
    return cache.get(path)!;
  };
}

// 한 문서를 그리는 동안 끼워 넣은 하위 문서까지 함께 쓰는 틀 호출 제한과 캐시.
export const agendaBudget = () => ({
  remaining: 200,
  templates: new Map<string, ReturnType<Load>>(),
  slots: new Map<string, ReturnType<Load>>(),
});

// 하위 안건 문서가 있으면 그 내용, 없으면 작성 버튼, 만들 수 없는 이름이면 빈 문자열.
export async function agendaSlot(
  host: TemplatePage,
  name: string,
  form: string,
  pages: TemplatePage[],
  load: Load
) {
  const title = host.title + '/' + name;
  const slug = slugify(name);
  if (!slug || /[{}<>\/\n]/.test(name)) return '';
  const path = host.path + '/' + slug;
  // 제목이 같은 다른 위원회의 안건을 끼워 넣지 않도록 바로 아래 문서만 본다.
  const child =
    pages.find((p) => p.path === path) ??
    pages.find((p) => p.title === title && parentPath(p.path) === host.path);
  const page = child && (await load(child.path));
  if (page) return prefixIds(page.render, slug);
  const href =
    '/docs/' +
    path.split('/').map(encodeURIComponent).join('/') +
    '?mode=edit&form=' +
    encodeURIComponent(form);
  return (
    '<p><a class="wiki-section-action" href="' +
    escapeHtml(href) +
    '">' +
    escapeHtml(name) +
    ' 작성하기</a></p>'
  );
}

// 끼워 넣은 문서의 제목 위치가 안건지의 다른 안건과 겹치지 않게 한다.
// 각주(fn1, fnref1)는 MarkdownViewer가 앞부분으로 알아보므로 이름을 뒤에 붙인다.
function prefixIds(html: string, name: string) {
  const rename = (id: string) => (/^fn(ref)?\d/.test(id) ? id + '-' + name : name + '-' + id);
  const doc = parseFragment(html);
  const visit = (node: DefaultTreeAdapterMap['parentNode']) => {
    for (const child of node.childNodes) {
      if (!('attrs' in child)) continue;
      for (const attr of child.attrs) {
        if (attr.name === 'id') attr.value = rename(attr.value);
        else if (attr.name === 'aria-describedby')
          attr.value = attr.value.split(' ').map(rename).join(' ');
        else if (attr.name === 'href' && attr.value.startsWith('#'))
          attr.value = '#' + rename(attr.value.slice(1));
      }
      visit(child);
    }
  };
  visit(doc);
  return serialize(doc);
}

// 옮겨 온 문서에 글자로 남은 <inputbox> 중 안건 작성용만 버튼이나 내용으로 바꾸고 나머지는 숨긴다.
export async function fillInputboxes(
  html: string,
  host: TemplatePage,
  pages: TemplatePage[],
  load: Load
) {
  const parts = html.split(/(?:<p>)?&lt;inputbox&gt;([^<]*?)&lt;\/inputbox&gt;(?:\s*<\/p>)?/);
  const read = once(load);
  for (let i = 1; i < parts.length; i += 2) {
    const field = (key: string) =>
      parts[i].match(new RegExp('^' + key + '=(.*)$', 'm'))?.[1].trim() ?? '';
    const title = field('default').replaceAll('&amp;', '&');
    const form = field('preload').replace(/^틀:|\/preload$/g, '');
    parts[i] =
      title.startsWith(host.title + '/') && isAgendaForm(form)
        ? await agendaSlot(host, title.slice(host.title.length + 1), form, pages, read)
        : '';
  }
  return parts.join('');
}
