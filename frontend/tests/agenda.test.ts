import assert from 'node:assert/strict';
import test from 'node:test';

import { agendaBody, agendaDraft, agendaSlot, fillInputboxes } from '../lib/agenda';
import { findDocumentConflict } from '../lib/documentConflict';
import { childSlug } from '../lib/parseMarkdown';
import { injectTemplates } from '../lib/templateRenderer';

const host = {
  title: '학부총학생회:2019 제4차 중앙운영위원회/안건지',
  path: '학부총학생회:2019-제4차-중앙운영위원회/안건지',
};

void test('하위 문서 제목은 상위 문서 아래의 주소가 된다', () => {
  assert.equal(childSlug(host.title + '/심의안건1', host.path), '심의안건1');
  assert.equal(childSlug(host.title + '/심의안건 1', host.path), '심의안건-1');
  assert.equal(childSlug('심의안건1', host.path), '심의안건1');
  assert.equal(childSlug('예산/결산', '학생회'), '예산결산');
  assert.equal(childSlug('예산/결산', ''), '예산결산');
  const existing = { id: 1, title: '다른 제목', path: host.path + '/심의안건1' };
  assert.equal(findDocumentConflict([existing], host.title + '/심의안건1', host.path)?.id, 1);
});

const box = (title: string, form: string) =>
  '<h1>안건</h1><p>&lt;inputbox&gt;\ntype=create\ndefault=' +
  title +
  '\nhidden=yes\nbuttonlabel=작성하기\npreload=' +
  form +
  '\npreloadparams[]=2026.12.22.\n&lt;/inputbox&gt;\n</p><div></div>';
const child = { title: host.title + '/심의안건1', path: host.path + '/심의안건1' };

void test('없는 안건은 양식을 고른 작성 버튼이 된다', async () => {
  const html = await fillInputboxes(
    box(child.title, '틀:안건 칸/preload'),
    host,
    [host],
    async () => null
  );
  const href = html.match(
    /<a class="wiki-section-action" href="([^"]+)">심의안건1 작성하기<\/a>/
  )?.[1];
  assert.equal(
    decodeURIComponent(href ?? ''),
    '/docs/' + child.path + '?mode=edit&amp;form=안건 칸'
  );
  assert.doesNotMatch(html, /inputbox/);
});
void test('있는 안건은 내용을 보여 주고 제목 위치가 겹치지 않는다', async () => {
  const load = async () => ({ render: '<h2 id="배경"><a href="#배경">¶</a>배경</h2>' });
  const html = await fillInputboxes(
    box(child.title, '틀:안건 칸/preload'),
    host,
    [host, child],
    load
  );
  assert.match(html, /<h2 id="심의안건1-배경"><a href="#심의안건1-배경">/);
  assert.doesNotMatch(html, /작성하기/);
});
void test('안건 버튼이 아닌 태그는 숨긴다', async () => {
  for (const [title, form] of [
    ['학부총학생회:2026 제1차 중앙운영위원회', '틀:회의 공고/작성/preload'],
    [host.title + '/{{{1}}}', '틀:안건 칸/preload'],
    ['', ''],
  ])
    assert.equal(
      await fillInputboxes(box(title, form), host, [host], async () => null),
      '<h1>안건</h1><div></div>'
    );
});
void test('양식은 정해진 이름만 쓰고 날짜는 한국 시간이다', () => {
  assert.match(
    agendaBody('안건 칸', new Date('2026-12-30T16:00:00Z')) ?? '',
    /작성일\*\* 2026\.12\.31\n/
  );
  assert.equal(agendaBody('constructor'), undefined);
});

void test('새 안건지의 안건 칸은 버튼이나 내용이 된다', async () => {
  const template = { title: '틀:안건 칸', path: '틀:안건-칸' };
  const load = async (path: string) => ({
    render: path === child.path ? '<h2 id="배경">배경</h2>' : '예전 틀',
  });
  const pages = [host, template, child];
  const html = await injectTemplates(
    '<p>{{안건 칸|심의안건1|예산안}}</p><p>{{안건 칸|심의안건2|a &lt;b&gt;|발의자=회장}}</p>',
    pages,
    load,
    undefined,
    host.path
  );
  assert.match(html, /<h1 id="심의안건1">심의안건1 예산안<\/h1><h2 id="심의안건1-배경">/);
  assert.match(html, /심의안건2 a &lt;b&gt;<\/h1><p><strong>안건 발의자<\/strong> 회장<\/p>/);
  assert.match(html, />심의안건2 작성하기</);
  assert.doesNotMatch(html, /예전 틀|<p><section/);
  // 문서 위치를 모르는 틀 미리보기는 지금과 같다.
  assert.equal(
    await injectTemplates('<p>{{안건 칸|심의안건1}}</p>', pages, load),
    '<p>예전 틀</p>'
  );
});

void test('작성 화면은 상위 문서와 양식이 모두 맞을 때만 제목과 본문을 채운다', () => {
  const now = new Date('2026-12-30T00:00:00Z');
  assert.deepEqual(agendaDraft('심의안건 1', host.path, '안건 칸', [host], now), {
    title: host.title + '/심의안건 1',
    body: agendaBody('안건 칸', now),
  });
  for (const [parent, form] of [
    [host.path, undefined],
    [host.path, ['안건 칸', '안건 칸']],
    [host.path, 'constructor'],
    ['없는-문서', '안건 칸'],
    ['', '안건 칸'],
  ] as const)
    assert.equal(agendaDraft('심의안건1', parent, form, [host]), undefined);
});

const short = { title: '안건지', path: '가위원회/안건지' };
const hrefPath = (html: string) =>
  decodeURIComponent(html.match(/href="\/docs\/([^"?]+)\?/)?.[1] ?? '');

void test('버튼 주소는 작성 화면에서 그대로 저장했을 때의 주소와 같다', async () => {
  for (const parent of [host, short]) {
    const button = hrefPath(
      await agendaSlot(parent, '심의안건 1', '안건 칸', [], async () => null)
    );
    const draft = agendaDraft('심의안건 1', parent.path, '안건 칸', [parent]);
    assert.equal(button, parent.path + '/심의안건-1');
    assert.equal(parent.path + '/' + childSlug(draft?.title ?? '', parent.path), button);
  }
  assert.equal(agendaDraft('a', short.path, '안건 칸', [short])?.title, 'a');
});

void test('제목이 같아도 다른 상위 문서의 안건은 끼워 넣지 않는다', async () => {
  const other = { title: '안건지/a', path: '나위원회/안건지/a' };
  const load = async () => ({ render: '남의 안건' });
  assert.match(await agendaSlot(short, 'a', '안건 칸', [short, other], load), /a 작성하기/);
  const own = { title: '안건지/a', path: short.path + '/옮긴-이름' };
  assert.equal(await agendaSlot(short, 'a', '안건 칸', [short, own], load), '남의 안건');
});

void test('안건 칸에도 호출 제한과 캐시가 있다', async () => {
  const slot = (name: string | number) => '{{안건 칸|' + name + '}} ';
  const kids = Array.from({ length: 1000 }, (_, i) => ({
    title: '안건지/' + i,
    path: short.path + '/' + i,
  }));
  let loads = 0;
  const run = async (body: string, pages: (typeof short)[], child = 'x') => {
    loads = 0;
    const load = async () => (loads++, { render: child });
    return injectTemplates('<p>' + body + '</p>', pages, load, undefined, short.path);
  };
  const many = kids.map((_, i) => slot(i)).join('');
  assert.match(await run(many, [short, ...kids]), /\[틀 호출 제한: 틀:안건 칸\]/);
  assert.equal(loads, 200);
  await run(slot(0).repeat(1000), [short, ...kids]);
  assert.equal(loads, 1);
  // 6단계로 겹쳐도 안건 안의 안건 칸은 펼치지 않는다.
  const deep = [1, 2, 3, 4, 5, 6].map((k) => ({
    title: short.title + '/a'.repeat(k),
    path: short.path + '/a'.repeat(k),
  }));
  const body = '<p>' + slot('a').repeat(8) + '</p>';
  assert.match(await run(slot('a').repeat(8), [short, ...deep], body), /\{\{안건 칸\|a\}\}/);
  assert.equal(loads, 1);
  // 하위 문서의 틀 호출도 같은 200번 안에서 센다.
  const template = { title: '틀:t', path: '틀:t' };
  const nested = await run(many, [short, template, ...kids], '<p>{{t}} {{t}}</p>');
  assert.equal(nested.match(/작성하기/g), null);
  assert.ok(loads <= 201 && loads > 60, String(loads));
});

void test('끼운 문서의 각주는 fn 모양을 유지한다', async () => {
  const load = async () => ({
    render:
      '<a href="#fn1" id="fnref1" aria-describedby="footnote-label">1</a>' +
      '<h2 id="footnote-label">각주</h2><li id="fn1"><a href="#fnref1:1">b</a></li>',
  });
  const html = await agendaSlot(host, '심의안건1', '안건 칸', [host, child], load);
  assert.match(
    html,
    /href="#fn1-심의안건1" id="fnref1-심의안건1" aria-describedby="심의안건1-footnote-label"/
  );
  assert.match(html, /<li id="fn1-심의안건1"><a href="#fnref1:1-심의안건1">/);
});

void test('inputbox는 다른 태그를 넘어가지 않는다', async () => {
  const html = '<pre>&lt;inputbox&gt;\nx</pre><p>중요한 내용</p>' + box(child.title, '틀:안건 칸');
  const out = await fillInputboxes(html, host, [host], async () => null);
  assert.match(out, /^<pre>&lt;inputbox&gt;\nx<\/pre><p>중요한 내용<\/p>/);
  assert.match(out, /작성하기/);
});

void test('예결산과 재인준 양식의 제목에는 원래 양식처럼 연도가 붙는다', () => {
  const headings = (name: string) => agendaBody(name)?.match(/^## .+$/gm);
  assert.deepEqual(
    headings('예결산 심의 안건 칸'),
    ['사업계획서', '예산안', '사업보고서', '결산'].map((t) => '## (20YY년도) (0분기) ' + t)
  );
  assert.deepEqual(headings('특별기구 재인준 안건 칸'), [
    ...['결산', '예산안', '활동보고서', '활동계획서', '회원명부'].map(
      (t) => '## (연도) (학기) ' + t
    ),
    '## 자치규칙',
  ]);
});
