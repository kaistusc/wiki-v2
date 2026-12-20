import assert from 'node:assert/strict';
import test from 'node:test';

import { parseFragment, serialize } from 'parse5';

import { injectTemplates } from '../lib/templateRenderer';
import { templateCalls } from '../lib/templateSyntax';
import {
  designParameters,
  labelText,
  moveBranch,
  readDesign,
  serializeDesign,
  visualCall,
  readValues,
  renderDesign,
  type Design,
} from '../lib/visualTemplate';

const design: Design = {
  type: '정보상자',
  description: '',
  position: '오른쪽',
  fields: ['detail', 'shared', 'optional'].map((id, i) => ({
    id,
    kind: '일반 항목',
    label: id,
    body: i === 1 ? '공통 내용' : '',
    fixed: i === 1,
    required: false,
    hide: true,
  })),
};
const pages = [
  { title: '틀:시험', path: 'a' },
  { title: '틀:하위', path: 'b' },
];
const values = {
  detail:
    '[문서](/docs/test) ![사진](/uploads/a.jpg) [파일](/uploads/b.pdf)\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n{{하위|중첩}}\n\n텍스트[^1]\n\n[^1]: 각주',
  shared: '무시할 내용',
};
const call = visualCall('틀:시험', values);
const load = async (path: string) =>
  path === 'a' ? { content: serializeDesign(design), render: '' } : { render: '<p>{{{1}}}</p>' };

void test('시각 틀과 문서별 서식을 손실 없이 저장한다', () => {
  assert.deepEqual(readDesign(serializeDesign(design)), design);
  assert.deepEqual(readValues(templateCalls(call)[0].args), values);
});
void test('공통 내용과 빈 항목 설정을 유지하며 표, 사진, 링크와 중첩 틀을 펼친다', async () => {
  const out = await injectTemplates('<p>' + call + '</p>', pages, load);
  for (const v of [
    '<table>',
    '<img',
    'href="/docs/test"',
    '공통 내용',
    '중첩',
    '각주',
    '/uploads/b.pdf',
  ])
    assert.ok(out.includes(v), v);
  assert.doesNotMatch(out, /무시할 내용|vt-label">optional/);
});
void test('같은 틀이 반복되어도 각주 및 복귀 링크가 개별 대상을 가리킨다', async () => {
  const out = await injectTemplates(call + call, pages, load);
  const links = [...out.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(links).size, 4);
  for (const id of links) assert.ok(out.includes('id="' + id + '"'));
});
void test('재정렬 또는 항목명 변경 시 기존 입력을 유지한다', () => {
  const changed = {
    ...design,
    fields: design.fields
      .slice()
      .reverse()
      .map((f) => ({ ...f, label: '새 이름' })),
  };
  assert.match(renderDesign(changed, values), /새 이름<\/div><div><p><a href="\/docs\/test"/);
});
void test('잘못된 스타일과 임의 HTML을 배제한다', () => {
  const old = { ...design, width: 480, color: 'red;', background: '#123456', border: '#abcdef' };
  assert.deepEqual(readDesign(serializeDesign(old)), design);
  assert.doesNotMatch(renderDesign(old), /style=/);
  assert.doesNotMatch(renderDesign(design, { detail: '<script>alert(1)</script>' }), /<script/);
});
void test('이전 문법과 순환 호출 제한을 유지한다', async () => {
  assert.equal(await injectTemplates('(*틀:하위|하나) {{하위|둘}}', pages, load), '하나 둘');
  assert.match(
    await injectTemplates(visualCall('틀:시험', { detail: '{{시험}}' }), pages, load),
    /틀 호출 제한/
  );
});

void test('기존 배치를 본문 전체 너비와 오른쪽으로 통합한다', () => {
  for (const [old, layout] of [
    ['왼쪽', 'vt-side'],
    ['오른쪽', 'vt-side'],
    ['가운데', 'vt-full'],
    ['전체 너비', 'vt-full'],
  ]) {
    const parsed = readDesign(serializeDesign(design).replace('오른쪽', old));
    assert.ok(parsed);
    assert.ok(renderDesign(parsed).includes('vt-box ' + layout));
  }
});

const grouped: Design = {
  ...design,
  dark: true,
  fields: ['집행기구', '전문기구', '감사원', '특별기구', '기타'].map((label, i) => ({
    ...design.fields[0],
    label,
    id: 'item' + i,
    depth: [0, 1, 2, 1, 0][i],
  })),
};
void test('하위 행 수와 깊이에 따라 상위 이름과 내용 셀을 병합한다', async () => {
  const saved = serializeDesign(grouped);
  assert.deepEqual(readDesign(saved), grouped);
  const result = await injectTemplates(
    visualCall('틀:시험', { item2: '[링크](/docs/test)', item3: '자료', item4: '정보' }),
    pages,
    async () => ({ content: saved, render: '' })
  );
  assert.match(result, /vt-dark/);
  assert.match(result, /<th rowspan="2">집행기구<\/th>/);
  assert.match(result, /<th rowspan="1">감사원<\/th><td colspan="1"><p><a href="\/docs\/test"/);
  assert.match(result, /특별기구<\/th><td colspan="2">/);
  assert.match(result, /기타<\/th><td colspan="3">/);
});
void test('빈 행은 제외하고 마지막 하위 항목이 사라지면 기본 배경으로 표시한다', () => {
  const output = renderDesign(grouped, { item3: '자료' });
  assert.doesNotMatch(output, /감사원|전문기구|기타/);
  assert.match(output, /rowspan="1">집행기구/);
  assert.doesNotMatch(renderDesign({ ...design, dark: true }), /vt-dark/);
  assert.doesNotMatch(renderDesign({ ...grouped, dark: false }), /vt-dark/);
});
void test('같은 단계의 이동은 하위 묶음을 유지하고 잘못된 단계는 거부한다', () => {
  const fields = grouped.fields;
  const moved = moveBranch(fields, 1, 3);
  assert.deepEqual(
    moved.map((f) => f.id),
    ['item0', 'item3', 'item1', 'item2', 'item4']
  );
  assert.deepEqual(moveBranch(moved, 2, 1), fields);
  assert.deepEqual(moveBranch(fields, 0, 4), [fields[4], ...fields.slice(0, 4)]);
  assert.equal(moveBranch(fields, 0, 2), fields);
  assert.equal(readDesign(serializeDesign({ ...grouped, fields: fields.slice(1) })), undefined);
});

const withParams: Design = {
  ...grouped,
  fields: grouped.fields.map((f, i) => ({
    ...f,
    fixed: true,
    label: i === 0 ? '제{{{기수|1}}}대' : i === 1 ? '{{{조직|학생회}}}' : f.label,
    body: i === 2 ? '**제{{{기수|1}}}대** {{{조직|학생회}}} 회장' : i === 3 ? '서기' : '',
  })),
};
void test('고정 구성 요소와 병합된 항목 이름에서 같은 매개변수를 공유한다', async () => {
  assert.deepEqual([...designParameters(withParams).keys()], ['기수', '조직']);
  const loadDesign = async () => ({ render: '', content: serializeDesign(withParams) });
  const args = { 'param:기수': '38', 'param:조직': '총학생회' };
  for (const call of [visualCall('틀:시험', args), '{{시험|기수=38|조직=총학생회}}']) {
    const result = await injectTemplates(call, pages, loadDesign);
    assert.match(result, /<th rowspan="2">제38대<\/th>/);
    assert.match(result, /<th rowspan="1">총학생회<\/th>/);
    assert.match(result, /<strong>제38대<\/strong> 총학생회 회장/);
  }
  assert.match(renderDesign(withParams), /제1대/);
});
void test('일반 항목 이름과 내용은 독립적으로 바꾸고 항목 이름의 HTML은 이스케이프한다', () => {
  const template = {
    ...design,
    fields: [{ ...design.fields[0], label: '{{{직책}}}', body: '{{{이름|미정}}}' }],
  };
  const html = renderDesign(template, { 'param:직책': '<회장>', detail: '김가은' });
  assert.match(serialize(parseFragment(html)), /&lt;회장&gt;/);
  assert.match(html, /김가은/);
  assert.doesNotMatch(html, /미정/);
});

void test('항목명에 위키 링크, 외부 링크, 굵게와 매개변수를 함께 적용한다', () => {
  const source = '[**제{{{기수}}}대**](/docs/council) · [홈페이지](https://example.org/)';
  const d = { ...design, fields: [{ ...design.fields[0], label: source, body: '내용' }] };
  const saved = readDesign(serializeDesign(d));
  assert.ok(saved);
  const out = renderDesign(saved, { 'param:기수': '38' });
  assert.ok(out.includes('<a href="/docs/council"><strong>제38대</strong></a>'));
  assert.ok(out.includes('<a href="https://example.org/">홈페이지</a>'));
  assert.equal(labelText(source), '제{{{기수}}}대 · 홈페이지');
});
void test('병합된 상위 이름과 하위 이름에 링크와 서식을 렌더링한다', () => {
  const fields = grouped.fields.map((f, i) => ({
    ...f,
    label:
      i === 0
        ? '[조직](/docs/group)'
        : i === 1
          ? '**분과**'
          : i === 2
            ? '[신규](/write?title=new)'
            : f.label,
  }));
  const out = renderDesign({ ...grouped, fields }, { item2: 'A', item3: 'B' });
  assert.ok(out.includes('<th rowspan="2"><a href="/docs/group">조직</a></th>'));
  assert.ok(out.includes('<strong>분과</strong>'));
  assert.ok(out.includes('<a href="/write?title=new">신규</a>'));
});
void test('항목명에 입력한 스크립트와 위험한 링크를 제거한다', () => {
  const fields = [
    {
      ...design.fields[0],
      label: '<script>alert(1)</script>\n\n[링크](javascript:alert)',
      body: '내용',
    },
  ];
  assert.doesNotMatch(renderDesign({ ...design, fields }), /<script|javascript:/);
});
