import assert from 'node:assert/strict';
import test from 'node:test';

import { needsOcr, pdfMarkdown, readPdfLines } from '../lib/pdfMarkdown.ts';

function row(text, y, { x = 70, size = 10, fontName = 'regular', width = 445 } = {}) {
  return {
    str: text,
    transform: [size, 0, 0, size, x, y],
    width,
    height: size,
    fontName,
    hasEOL: true,
  };
}

function page(pageNumber, items) {
  return readPdfLines({
    pageNumber,
    view: [0, 0, 600, 840],
    getTextContent: async () => ({ items, styles: { regular: {}, bold: {} } }),
    getOperatorList: async () => ({}),
    commonObjs: {
      has: () => true,
      get: (id) => ({ name: id === 'bold' ? 'ABCDEF+MalgunGothicBold' : 'MalgunGothic' }),
    },
  });
}

test('페이지 경계에서 쪽 번호만 빼고 잘린 단어와 목록을 잇는다', async () => {
  const rows = [
    ...(await page(3, [
      row('3', 52),
      row('○ 취지를 벗어나', 102),
      row('지 않는 범위에서 권한을 위임하', 84),
    ])),
    ...(await page(4, [
      row('4', 52),
      row('고자 함.', 742),
      row('○ 명의로 공', 724),
      row('표할 예정임.', 706),
      row('1. 문제가 발생할 때,', 688, { width: 285 }),
      row('전학대회는 소송권을 위임할 수 있다.', 670, { x: 90 }),
      row('2. 별도 항목이다.', 652),
    ])),
  ];
  assert.equal(
    pdfMarkdown(rows),
    '○ 취지를 벗어나지 않는 범위에서 권한을 위임하고자 함.\n\n○ 명의로 공표할 예정임.\n\n1. 문제가 발생할 때, 전학대회는 소송권을 위임할 수 있다.\n\n2. 별도 항목이다.'
  );
});

test('큰 제목, 소제목, 문장 안의 굵은 글꼴을 구분한다', async () => {
  const rows = await page(1, [
    row('문서 제목', 750, { size: 18 }),
    row('사업 계획', 710, { size: 12 }),
    { ...row('본문의 ', 685, { width: 32 }), hasEOL: false },
    { ...row('강조', 685, { x: 102, width: 20, fontName: 'bold' }), hasEOL: false },
    row(' 부분입니다.', 685, { x: 122 }),
    row('다음 문장입니다.', 665),
  ]);
  assert.equal(
    pdfMarkdown(rows),
    '## 문서 제목\n\n### 사업 계획\n\n본문의 **강조** 부분입니다.\n\n다음 문장입니다.'
  );
});

test('용지 규격과 반복되는 머리말·꼬리말을 제외하고 본문의 수치와 문장을 보존한다', async () => {
  const rows = [
    ...(await page(1, [
      row('회의자료', 810),
      row('210㎜X297㎜(백상지 80g/㎡) 규격을 사용한다.', 600),
      row('210mm × 297mm', 440),
      row('회의자료', 360),
      row('210㎜X297㎜(백상지 80g/㎡)', 62),
      row('인쇄용', 24),
    ])),
    ...(await page(2, [
      row('회의자료', 810),
      row('결의문 끝.', 690),
      row('210 mm × 297 mm (백상지 80 g/m²)', 54),
      row('인쇄용', 24),
    ])),
  ];
  const body = pdfMarkdown(rows);
  assert.equal(
    body,
    '210㎜X297㎜(백상지 80g/㎡) 규격을 사용한다.\n\n210mm × 297mm\n\n회의자료\n\n결의문 끝.'
  );
});

test('스캔본과 깨진 글꼴만 OCR로 넘긴다', async () => {
  assert.equal(needsOcr([]), true);
  for (const text of ['\u0000\u0002\u0003abc', '���', '\uE123\uE321']) {
    assert.equal(needsOcr(await page(1, [row(text, 500)])), true);
  }
  for (const text of ['제20차 중앙선거관리위원회 회의록', '2026. 11. 13.', 'KAIST']) {
    assert.equal(needsOcr(await page(1, [row(text, 500)])), false);
  }
});

test('세칙의 장·절·조와 항·호를 구분하고 페이지 사이에서 갈라진 어미를 붙인다', async () => {
  const rows = [
    ...(await page(1, [
      row('제1장 총칙', 710),
      row('제1절 원칙', 680),
      row('제1조(목적)', 650),
      row('1. 자유로', 630, { x: 90 }),
      row('운 선거를 시행하여', 612, { x: 108 }),
      row('야 한다.', 594, { x: 108 }),
      row('1. 대표자 선거', 576, { x: 108 }),
      row('2. 다음을 따른', 558, { x: 90 }),
    ])),
    ...(await page(2, [row('다.', 700, { x: 108 }), row('제2조(정의)', 670)])),
  ];
  assert.equal(
    pdfMarkdown(rows),
    [
      '## 제1장 총칙',
      '### 제1절 원칙',
      '#### 제1조(목적)',
      '1. 자유로운 선거를 시행하여야 한다.',
      '   1. 대표자 선거',
      '2. 다음을 따른다.',
      '#### 제2조(정의)',
    ].join('\n\n')
  );
});
