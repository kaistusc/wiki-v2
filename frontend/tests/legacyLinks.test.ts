import assert from 'node:assert/strict';
import test from 'node:test';

import {
  findTitle,
  normalizeReferences,
  parseReference,
  shortDocumentLinks,
  wikiReference,
  wikiTitle,
} from '../lib/documentLink';
import { editorToStorage, storageToEditor } from '../lib/wikiLinkTransform';
import { renderWikiLinks } from '../lib/wikiLinks';
import { parseNavbox } from '../lib/navbox';

const docx = 'VOK 2019년도 하반기 사업 계획서.docx';
const law = '학부총학생회:동아리연합회칙';
const pages = [
  { id: 1, title: '파일:' + docx, path: '파일:vok-2019년도-하반기-사업-계획서-docx' },
  { id: 2, title: law, path: law },
  { id: 3, title: law + ':공용공간사용세칙', path: law + ':공용공간사용세칙' },
  { id: 4, title: 'Official', path: 'official' },
  { id: 5, title: '학부 총학생회장단', path: '학부-총학생회장단' },
  { id: 6, title: '학생회칙', path: '학생회칙' },
];
const byTitle = new Map(pages.map((p) => [p.title, p]));
const byId = new Map(pages.map((p) => [p.id, p]));

void test('옛 이름공간 별칭, 앞 콜론, 밑줄을 하나의 제목으로 정리한다', () => {
  assert.equal(wikiTitle(':파일:VOK_2019년도_하반기_사업_계획서.docx'), '파일:' + docx);
  assert.equal(wikiTitle('미디어:' + docx), '파일:' + docx);
  assert.equal(wikiTitle('Official:동아리연합회칙'), law);
  assert.equal(wikiTitle('학부총: 학생회칙'), '학부총학생회:학생회칙');
  assert.equal(wikiTitle('카이위키:편집 지침'), '카이위키:편집 지침');
  assert.deepEqual(findTitle('학생회칙#제62조(위원회)', byTitle), {
    page: pages[5],
    hash: '제62조(위원회)',
  });
  const odd = { title: '학생회 (A&B) #1' };
  assert.deepEqual(findTitle(odd.title, new Map([[odd.title, odd]])), { page: odd, hash: '' });
});

void test('이름공간의 콜론은 표시 이름 구분자로 읽지 않는다', () => {
  const file = '파일:' + docx;
  assert.deepEqual(parseReference(':' + file), { title: file, label: file });
  assert.deepEqual(parseReference(':' + file + '|계획서'), { title: file, label: '계획서' });
  const missing = '학부총학생회:2021 제20차 중앙운영위원회/안건지/논의안건2';
  assert.equal(parseReference(missing).title, missing);
  assert.deepEqual(parseReference('학생회:회장'), { title: '학생회', label: '회장' });
  assert.equal(parseReference(pages[2].title).label, '공용공간사용세칙');
  assert.equal(parseReference(pages[2].title, byTitle).title, pages[2].title);
});

void test('편집기를 열고 저장해도 첨부파일과 절 링크가 바뀌지 않는다', () => {
  for (const source of [
    '[[:파일:재정운용세칙 일부개정세칙안 신구조문대비표.pdf|대비표]]',
    '[[:파일:' + docx + ']]',
    '[[파일:' + docx + ']]',
    '[[미디어:-KAIST 융합인재학부- 22 1분기 결산안.pdf]]',
    '[[분류:공고]]',
  ])
    assert.equal(editorToStorage(storageToEditor(source, byId), byTitle), source);
  const link = '[[:파일:' + docx + '|계획서]]';
  assert.equal(normalizeReferences(link), link);
  const stored = editorToStorage('[[학생회칙#제62조(위원회)|제62조]]', byTitle);
  assert.equal(stored, '[[wiki:6#제62조(위원회)|제62조]]');
  assert.equal(editorToStorage(storageToEditor(stored, byId), byTitle), stored);
  assert.match(
    renderWikiLinks(stored, byId, byTitle),
    /href="\/docs\/[^"#]+#%EC%A0%9C62[^"]+"[^>]*>제62조</
  );
});

void test('짧은 표기로 되읽을 수 없는 제목은 세로줄로 적는다', () => {
  const title = pages[2].title;
  assert.equal(wikiReference(title, '세칙'), '[[' + title + '|세칙]]');
  assert.equal(parseReference(wikiReference(title).slice(2, -2)).title, title);
  assert.equal(wikiReference('프로젝트', '소개'), '[[프로젝트|소개]]');
  assert.equal(wikiReference('학생회', '회장'), '[[학생회:회장]]');
  const file = shortDocumentLinks('[계획서](/docs/' + pages[0].path + ')', pages);
  assert.equal(file, '[[:파일:' + docx + '|계획서]]');
});

void test('이름이 겹치는 문서도 편집기를 열고 저장할 때 대상이 바뀌지 않는다', () => {
  const all = [
    { id: 1, title: '학생회', path: 'council' },
    { id: 2, title: '학생회:회칙', path: 'council-rules' },
    { id: 3, title: '프로젝트: 신규', path: 'new-project' },
    { id: 4, title: law + ':세칙', path: 'bylaw' },
  ];
  const ids = new Map(all.map((p) => [p.id, p]));
  const titles = new Map(all.map((p) => [p.title, p]));
  for (const stored of [
    '[[wiki:1|회칙]]',
    '[[wiki:2]]',
    '[[wiki:3]] [[wiki:3|소개]]',
    '[[wiki:1#제1장: 총칙 #2]]',
    '[[missing:없는 문서: 부제]]',
    '|[[wiki:4\\|세칙]]|끝|',
  ])
    assert.equal(editorToStorage(storageToEditor(stored, ids), titles), stored);
  assert.match(storageToEditor('|[[wiki:4\\|세칙]]|끝|', ids), /세칙\\\|세칙/);
  const box = parseNavbox(':::둘러보기\n제목: 표\n- 묶음\n  - [[wiki:1#임기|회장]]\n:::', all);
  assert.match(box.design!.fields.at(-1)!.body!, /^\[회장\]\(\/docs\/council#%EC/);
});
