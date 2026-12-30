import assert from 'node:assert/strict';
import test from 'node:test';

import { agendaBody, fillInputboxes } from '../lib/agenda';
import { findDocumentConflict } from '../lib/documentConflict';
import { childSlug } from '../lib/parseMarkdown';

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
