import assert from 'node:assert/strict';
import test from 'node:test';

import { markdownToHtml } from '../lib/parseMarkdown';
import { editorToStorage, storageToEditor } from '../lib/wikiLinkTransform';
import { renderWikiLinks } from '../lib/wikiLinks';
import { configureLinks } from '../lib/configureLinks';
import {
  documentLink,
  documentMatches,
  missingDocumentTitle,
  wikiReference,
  shortDocumentLinks,
  normalizeReferences,
  escapeTableReferences,
} from '../lib/documentLink';
import { renderDesign, type Design } from '../lib/visualTemplate';
import { analyzeWantedPages } from '../lib/wantedPages';

void test('검색 결과가 없거나 일부만 일치하면 새 제목을 연결할 수 있다', () => {
  const pages = [{ title: '학생회 회칙', path: 'rules' }];
  assert.equal(documentMatches(pages, '  학생회 ').missing, '학생회');
  assert.equal(documentMatches(pages, '선거').missing, '선거');
  assert.equal(documentMatches(pages, '  ').missing, '');
  assert.equal(documentMatches(pages, '학생회 회칙').missing, '');
  const many = Array.from({ length: 51 }, (_, i) => ({ title: '학생회' + i, path: String(i) }));
  assert.equal(documentMatches([...many, ...pages], '학생회 회칙').missing, '');
  assert.equal(
    documentMatches([...many, { title: '학생회', path: 'council' }], '학생회').matches[0].path,
    'council'
  );
});
void test('표시 문구와 다른 원래 제목을 보존하고 생성 이후 기존 문서로 연결한다', () => {
  const title = '학생회 (A&B) #1';
  const body = documentLink(title, '회칙');
  const design: Design = {
    type: '정보상자',
    position: '오른쪽',
    description: '',
    fields: [
      { kind: '일반 항목', id: 'a', label: '참고', fixed: true, body, required: false, hide: true },
    ],
  };
  const html = renderDesign(design);
  const match = html.match(/<a href="([^"]+)">회칙<\/a>/);
  assert.ok(match);
  let href = match[1];
  assert.equal(missingDocumentTitle(href), title);
  assert.equal(
    analyzeWantedPages([{ title: '원문', path: 'source', content: body }]).missingLinks[0].name,
    title
  );
  const style = { color: '' };
  const container = {
    querySelectorAll: () => [
      {
        getAttribute: () => href,
        style,
        setAttribute: (_: string, url: string) => {
          href = url;
        },
        removeAttribute: () => {},
      },
    ],
  } as unknown as HTMLElement;
  configureLinks(container, []);
  assert.equal(style.color, '#ba0000');
  assert.equal(missingDocumentTitle(href), title);
  configureLinks(container, [{ title, path: 'rules' }]);
  assert.equal(href, '/docs/rules');
  assert.equal(style.color, '#0645ad');
});

void test('공백·특수문자와 영문 대소문자를 무시하고 제목 중간도 검색하고 앞부분 일치를 우선한다', () => {
  const pages = ['[KAIST] 12기_학생회', 'KAIST-13기 학생회', '제2 KAIST 12기 학생회'].map(
    (title, i) => ({ title, path: String(i) })
  );
  assert.deepEqual(documentMatches(pages, 'k.a-I sT').matches, pages);
  assert.deepEqual(documentMatches(pages, 'Kaist 1#2').matches, [pages[0], pages[2]]);
  assert.deepEqual(documentMatches(pages, '학생회').matches, pages);
  assert.equal(documentMatches(pages, 'kaist12기학생회').missing, '');
  assert.deepEqual(documentMatches(pages, ' · ! ').matches, pages);
  assert.equal(documentMatches(pages, ' · ! ').missing, '');
});
void test('한글 조합 중에도 일치하는 제목이 남고 조합이 끝나면 완성된 글자를 비교한다', () => {
  const pages = [{ title: '학생회', path: 'council' }];
  for (const q of ['ㅎ', '하', '학', '학ㅅ', '학새', '학생'])
    assert.deepEqual(documentMatches(pages, q, true).matches, pages);
  assert.deepEqual(documentMatches(pages, '하').matches, []);
  assert.deepEqual(documentMatches(pages, '학생회'.normalize('NFD')).matches, pages);
});

void test('로 검색 후 로그인 테스트를 선택하면 검색어 대신 선택한 제목과 경로를 쓴다', () => {
  const pages = [{ title: '로그인 테스트', path: 'login-test' }];
  for (const composing of [true, false]) {
    const {
      matches: [page],
    } = documentMatches(pages, '로', composing);
    assert.equal(documentLink(page.title, '', page.path), '[로그인 테스트](/docs/login-test)');
    assert.equal(documentLink(page.title, '로그인', page.path), '[로그인](/docs/login-test)');
  }
});

void test('문서 인용은 검색과 직접 입력 모두 짧은 위키 문법으로 저장하고 복원한다', () => {
  const pages = [{ id: 17, title: '학생 회칙', path: 'rules' }];
  const byId = new Map([[17, pages[0]]]);
  const byTitle = new Map([['학생 회칙', pages[0]]]);
  assert.equal(wikiReference('학생 회칙'), '[[학생 회칙]]');
  assert.equal(shortDocumentLinks('[회칙](/docs/rules)', pages), '[[학생 회칙:회칙]]');
  assert.equal(shortDocumentLinks(documentLink('새 문서', ''), pages), '[[새 문서]]');
  const stored = editorToStorage('[[ 학생 회칙 ]] [[학생 회칙|규칙]] [[ 새 문서 ]]', byTitle);
  assert.equal(storageToEditor(stored, byId), '[[학생 회칙]] [[학생 회칙:규칙]] [[새 문서]]');
  const html = renderWikiLinks(stored, byId, byTitle);
  assert.match(html, /href="\/docs\/rules" style="color:#0645ad;text-decoration:none">규칙/);
  assert.ok(html.includes('/write?title=' + encodeURIComponent('새 문서')));
  assert.match(html, /#ba0000;text-decoration:none/);
  assert.equal(
    renderWikiLinks('<code>[[wiki:17]]</code>', byId, byTitle),
    '<code>[[wiki:17]]</code>'
  );
});

void test('표의 문서 인용은 저장과 재편집 후에도 열과 표시 이름이 유지된다', async () => {
  const page = { id: 2, title: '학생회', path: 'council' };
  const byId = new Map([[2, page]]),
    byTitle = new Map([[page.title, page]]);
  const source =
    '|이름|링크|다음|\n|---|---|---|\n|[[학생회]]|[[학생회|회장]]|[[새 문서]]|\n|[[새 문서|새 글]]|[[학생회]]|끝|';
  const stored = editorToStorage(source, byTitle);
  const editor = storageToEditor(stored, byId);
  assert.equal(
    editor,
    '|이름|링크|다음|\n|---|---|---|\n|[[학생회]]|[[학생회:회장]]|[[새 문서]]|\n|[[새 문서:새 글]]|[[학생회]]|끝|'
  );
  assert.equal(editorToStorage(editor, byTitle), stored);
  const html = renderWikiLinks(await markdownToHtml(stored), byId, byTitle);
  assert.equal(html.match(/<td>/g)?.length, 6);
  assert.equal(html.match(/href="\/docs\/council"/g)?.length, 3);
  assert.equal(html.match(/href="\/write\?title=/g)?.length, 2);
  assert.match(html, />회장<\/a>/);
  assert.match(html, />새 글<\/a>/);
  assert.doesNotMatch(html, /\[\[/);
});
void test('일반 문장과 코드 예제의 구분자는 변경하지 않는다', () => {
  const body = '[[학생회|회장]] [[새 글|참고]]\n```\n|[[학생회|예제]]|\n```';
  assert.equal(escapeTableReferences(body), body);
});

void test('문서 인용은 콜론을 사용하고 이전 표 문법과 틀 이름을 유지한다', () => {
  assert.equal(wikiReference('학생회', '회장'), '[[학생회:회장]]');
  assert.equal(normalizeReferences('[[학생회\\|회장]] `[[예|시]]`'), '[[학생회:회장]] `[[예|시]]`');
  const page = { id: 4, title: '틀:조직도', path: 'nav' };
  const source = '[[틀:조직도:조직]] [[틀:조직도]]';
  assert.equal(
    storageToEditor(editorToStorage(source, new Map([[page.title, page]])), new Map([[4, page]])),
    source
  );
});

void test('문서명과 경로 중간 일치는 정확한 제목과 앞부분 일치 뒤에 표시한다', () => {
  const pages = [
    { title: '정기 회의록', path: 'meeting' },
    { title: '회의록 작성법', path: 'guide' },
    { title: '자료', path: '학생회/회의록/자료' },
    { title: '회의록', path: 'records' },
  ];
  assert.deepEqual(documentMatches(pages, '회의록').matches, [
    pages[3],
    pages[1],
    pages[0],
    pages[2],
  ]);
});
