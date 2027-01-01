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
import { markdownToHtml } from '../lib/parseMarkdown';
import { tableKey } from '../lib/editorTable';
import { parseNavbox } from '../lib/navbox';
import { configureLinks, referenceLink } from '../lib/configureLinks';
import { legacyWikiPath, specialPath } from '../lib/legacyWiki';
import { readerPages } from '../lib/pageSubset';
import { sectionAnchor } from '../lib/sections';
import { fileNames, redirectTarget, referenceIndex, usesFile } from '../lib/references';
import { analyzeWantedPages } from '../lib/wantedPages';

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

const paths = new Map(pages.map((p) => [p.title, p.path]));
const write = (title: string) => '/write?title=' + encodeURIComponent(title);

void test('읽기 화면은 파일 문서로 연결하고 분류 표기는 숨긴다', () => {
  assert.deepEqual(referenceLink(':파일:' + docx + '|계획서', paths), {
    href: write('파일:' + docx),
    label: '계획서',
  });
  assert.equal(referenceLink('분류:공고', paths)?.href, '');
  assert.equal(
    referenceLink(':분류:정보 틀|정보 틀', paths)?.href,
    '/categories?name=' + encodeURIComponent('정보 틀')
  );
  const open = (title: string) => {
    let href = write(title);
    const style = { color: '' };
    const link = {
      getAttribute: () => href,
      style,
      setAttribute: (_: string, value: string) => (href = value),
      removeAttribute: () => {},
    };
    configureLinks({ querySelectorAll: () => [link] } as unknown as HTMLElement, pages);
    return [decodeURIComponent(href), style.color];
  };
  assert.deepEqual(open('파일:' + docx), ['/docs/' + pages[0].path, '#0645ad']);
  assert.deepEqual(open('Official:동아리연합회칙'), ['/docs/' + law, '#0645ad']);
  assert.deepEqual(open('학생회칙#제62조(위원회)'), ['/docs/학생회칙#제62조(위원회)', '#0645ad']);
  assert.deepEqual(open('특수:최근바뀜'), ['/recent', '#0645ad']);
  assert.equal(open('파일:VOK 2019활동회원명부.xlsx')[1], '#ba0000');
  const html = '<a href="' + write('학부총:동아리연합회칙') + '">회칙</a>';
  assert.deepEqual(
    readerPages(pages, 'x', html).map((p) => p.id),
    [2]
  );
});

void test('옛 주소의 별칭, 영문 이름공간, 대소문자, 특수 문서를 연결한다', () => {
  const to = (title: string) => decodeURIComponent(legacyWikiPath(title, pages) ?? '');
  assert.equal(to('Official:동아리연합회칙'), '/docs/' + law);
  assert.equal(to('File:VOK_2019년도_하반기_사업_계획서.docx'), '/docs/' + pages[0].path);
  assert.equal(to('official'), '/docs/official');
  assert.equal(to('특수:최근바뀜'), '/recent');
  assert.equal(specialPath('특수:버전'), null);
  assert.equal(to('카이위키:편집 지침'), '');
});

void test('절로 가는 넘겨주기와 번호 목록으로 옮겨진 넘겨주기를 인식한다', () => {
  const ids = new Map(pages.map((p) => [p.title, p.id]));
  const target = (content: string) => redirectTarget(content, ids);
  assert.deepEqual(target('1.  넘겨주기 [[학부 총학생회장단#비상대책위원장단]]'), {
    id: 5,
    hash: '비상대책위원장단',
  });
  assert.deepEqual(target('#넘겨주기 [[wiki:9]]'), { id: 9, hash: '' });
  assert.deepEqual(target('#넘겨주기 [[wiki:5#임기|단]]'), { id: 5, hash: '임기' });
  assert.deepEqual(target('#넘겨주기 [[missing:학생회칙]]'), { id: 6, hash: '' });
  assert.deepEqual(target('1.  넘겨주기 [[KAIST 학부 총학생회 학생문화공간위원회]]'), {
    id: undefined,
    hash: '',
  });
  assert.equal(target('1.  넘겨주기 [[학생회칙]]\n2.  다음 항목'), null);
  assert.equal(target('일반 본문\n#넘겨주기 [[wiki:9]]'), null);
});

void test('옛 절 이름을 새 제목 id에 맞춘다', () => {
  const approval = 'kai-인준안건3_학생복지위원회_위원장단_인준';
  const converted = [
    { id: 'kai-비상대책위원장단', text: '비상대책위원장단' },
    { id: approval, text: '인준안건3 학생복지위원회 위원장단 인준' },
    { id: 'kai-제5조(회원의_징계)', text: '제5조(회원의 징계)' },
  ];
  assert.equal(sectionAnchor('비상대책위원장단', converted), 'kai-비상대책위원장단');
  assert.equal(
    sectionAnchor(encodeURIComponent('제5조(회원의_징계)'), converted),
    'kai-제5조(회원의_징계)'
  );
  const old =
    '.EC.9D.B8.EC.A4.80.EC.95.88.EA.B1.B43_.ED.95.99.EC.83.9D.EB.B3.B5.EC.A7.80.EC.9C.84.EC.9B.90.ED.9A.8C_.EC.9C.84.EC.9B.90.EC.9E.A5.EB.8B.A8_.EC.9D.B8.EC.A4.80';
  assert.equal(sectionAnchor(old, converted), approval);
  for (const hash of ['총학생회장', 'fn1', '%'])
    assert.equal(sectionAnchor(hash, converted), undefined);
  const markdown = [
    { id: 'h-1', text: '¶ 심의안건1 격려금' },
    { id: 'h-2', text: '¶ 소집' },
    { id: 'h-3', text: '¶ 소집' },
  ];
  assert.equal(sectionAnchor('kai-심의안건1_격려금', markdown), 'h-1');
  assert.equal(sectionAnchor('소집_2', markdown), 'h-3');
});

void test('파일 사용은 이름, 변환된 링크, 저장 주소 중 하나로 판단한다', () => {
  const file = { id: 'f1', url: '/uploads/mw/f1.docx', original_name: 'ELKA_단칙.docx' };
  const page = (content: string, linked: string[] = []) => ({
    content,
    linked,
    names: fileNames(content),
  });
  assert.equal(usesFile(page('[[:파일:ELKA 단칙.docx|단칙]]'), file), true);
  assert.equal(usesFile(page('{{안건|첨부=ELKA 단칙.docx}}', ['f1']), file), true);
  assert.equal(usesFile(page('[원본](/uploads/mw/f1.docx)'), file), true);
  assert.equal(usesFile(page('|[[:파일:ELKA 단칙.docx\\|단칙]]|'), file), true);
  assert.equal(usesFile(page('ELKA 단칙.docx'), file), false);
  const added = { ...file, url: '/uploads/test/f1' };
  assert.equal(usesFile(page('[[파일:ELKA 단칙.docx]]'), added), false);
});

void test('역링크와 작성 필요 목록이 같은 제목 규칙을 쓴다', () => {
  const body =
    '[[:파일:VOK_2019년도 하반기 사업 계획서.docx|계획서]] [[미디어:예산.xlsx]] [[파일:logo.png|섬네일]] ' +
    '[[학생회칙#제62조(위원회)]] [[Official:동아리연합회칙]] [[분류:공고]] [[#예시 2]] [[Official:감사원 규칙]]';
  assert.deepEqual([...fileNames(body)], [docx, '예산.xlsx', 'logo.png']);
  const all = [
    ...pages.map((p) => ({ ...p, content: '' })),
    { id: 7, title: '안건', path: '안건', content: body },
    { id: 8, title: '끊긴 넘겨주기', path: '끊긴', content: '1.  넘겨주기 [[없는 문서]]' },
  ];
  const { incoming, broken } = referenceIndex(all);
  for (const id of [1, 2, 6]) assert.deepEqual([...incoming.get(id)!], [7]);
  assert.equal(incoming.has(4), false);
  assert.deepEqual(broken, [8]);
  assert.deepEqual(
    analyzeWantedPages(all).missingLinks.map((l) => l.name),
    ['없는 문서', '학부총학생회:감사원 규칙']
  );
});

void test('제목에 #, 밑줄, 연속 공백이 있어도 절 링크의 대상이 바뀌지 않는다', () => {
  const all = [
    '학생회',
    '학생회 #1',
    'C',
    'C#',
    '프로젝트: 신규',
    'Project:신규',
    '회의_1',
    'a  b',
  ].map((title, i) => ({ id: i + 1, title, path: 'p' + (i + 1) }));
  const ids = new Map(all.map((p) => [p.id, p]));
  const titles = new Map(all.map((p) => [p.title, p]));
  for (const { id } of all)
    for (const hash of ['', '#제1조', '#제1장: 총칙', '#a#b'])
      for (const label of ['', '|글자', '|a:b']) {
        const stored = '[[wiki:' + id + hash + label + ']]';
        assert.equal(editorToStorage(storageToEditor(stored, ids), titles), stored);
      }
  assert.deepEqual(findTitle('C#', new Map([['C', 1]])), { page: undefined, hash: '' });
  const wanted = [{ title: 'C', path: 'c', content: '[[C#]] [[C#역사]] [[D#역사]]' }];
  assert.deepEqual(
    analyzeWantedPages(wanted).missingLinks.map((l) => l.name),
    ['C#', 'D']
  );
});

void test('표 안에서 \\|로 적은 표시 이름은 저장하고 다시 열어도 칸과 대상이 같다', async () => {
  const row = '|[[학생회칙\\|회칙]]|[[:파일:' + docx + '\\|계획서]]|[[새 문서\\|새 글]]|';
  const table = '|가|나|다|\n|---|---|---|\n' + row;
  const stored = editorToStorage(table, byTitle);
  assert.ok(stored.includes('[[wiki:6\\|회칙]]'));
  const editor = storageToEditor(stored, byId);
  assert.equal(editorToStorage(editor, byTitle), stored);
  assert.equal(normalizeReferences(editor, byTitle), editor);
  const html = renderWikiLinks(await markdownToHtml(stored), byId, byTitle);
  assert.equal(html.match(/<td>/g)?.length, 3);
  assert.match(html, />회칙<\/a>/);
  assert.match(html, />새 글<\/a>/);
  assert.deepEqual(tableKey(table.split('\n'), 2, 1, 'Tab', false)?.column, row.indexOf('|[[새'));
});

void test('둘러보기 틀에 직접 적은 콜론 제목은 있는 문서로 연결한다', () => {
  const box = parseNavbox(
    ':::둘러보기\n제목: 표\n- 묶음\n  - [[' + pages[2].title + ']]\n:::',
    pages
  );
  assert.ok(box.design!.fields.at(-1)!.body!.includes(encodeURIComponent(pages[2].title)));
});

void test('a very long reference is not split at every #', () => {
  const titles = new Map([['a', 1]]);
  const start = performance.now();
  assert.equal(findTitle('a' + '#a'.repeat(15000), titles).page, undefined);
  assert.ok(performance.now() - start < 100);
  assert.equal(findTitle('a#' + '절'.repeat(300), titles).page, 1);
});
