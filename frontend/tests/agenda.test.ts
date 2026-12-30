import assert from 'node:assert/strict';
import test from 'node:test';

import { agendaBody, agendaDraft, fillInputboxes } from '../lib/agenda';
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
