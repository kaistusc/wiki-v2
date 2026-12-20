import assert from 'node:assert/strict';
import test from 'node:test';

import { calculatePermissions } from '../lib/pageRules';
import { templateActions, withTemplateActions } from '../lib/templateActions';
import { injectTemplates } from '../lib/templateRenderer';
import { serializeDesign } from '../lib/visualTemplate';

void test('read-only controls have no destructive or edit URL', () => {
  const html = templateActions('틀:예시', '틀:예시', false, { canEdit: false, canDelete: false });
  assert.equal(html.match(/href=/g)?.length, 2);
  assert.doesNotMatch(html, /mode=(delete|edit)/);
  assert.match(html, /mode=history/);
  assert.equal(html.match(/aria-disabled/g)?.length, 2);
});
void test('embedded and nested controls use their own target, format and permissions', async () => {
  const pages = [
    { title: '틀:밖', path: 'outside' },
    { title: '틀:안', path: 'inside' },
  ];
  const content = serializeDesign({
    type: '둘러보기',
    position: '전체 너비',
    description: '',
    fields: [
      {
        id: 'title',
        kind: '제목',
        label: '제목',
        body: '조직도',
        fixed: true,
        required: false,
        hide: true,
      },
    ],
  });
  const html = await injectTemplates(
    '<p>{{밖}}</p>',
    pages,
    async (path) => (path === 'outside' ? { render: '<p>{{안}}</p>' } : { render: '', content }),
    async (name, path, visual) =>
      templateActions(name, path, visual, {
        canEdit: path === 'inside',
        canDelete: path === 'outside',
      })
  );
  assert.match(html, /outside\?mode=delete/);
  assert.doesNotMatch(html, /outside\?mode=edit|inside\?mode=delete/);
  assert.match(html, /inside\?mode=edit/);
  assert.match(html, /조직도<\/p>\s*<\/div><\/div><\/div><span class="wiki-template-actions"/);
  assert.match(html, /시각 편집/);
  assert.match(html, /마크다운 편집/);
});

void test('editing the host document does not grant access to a template', () => {
  const groups = [
    {
      id: 1,
      name: 'editor',
      permissions: ['write:pages'],
      page_rules: [{ match: 'EXACT', path: '문서' }],
    },
  ];
  assert.equal(calculatePermissions(groups, '문서').canEdit, true);
  assert.equal(calculatePermissions(groups, '틀:조직도').canEdit, false);
  assert.equal(calculatePermissions([], '틀:조직도').canDelete, false);
  const editor = calculatePermissions(
    [{ ...groups[0], page_rules: [{ path: '틀:' }] }],
    '틀:조직도'
  );
  assert.equal(editor.canEdit, true);
  assert.equal(editor.canDelete, false);
});

void test('틀 관리 버튼은 전체 너비와 오른쪽 배치 모두 테두리 밖에 놓인다', () => {
  for (const layout of ['vt-side', 'vt-full']) {
    const box = '<div class="vt-box ' + layout + '"><div>내용</div></div>';
    const buttons = '<span class="wiki-template-actions">v · d · e · h</span>';
    assert.equal(
      withTemplateActions(box, buttons),
      '<div class="vt-frame ' + layout + '">' + box + buttons + '</div>'
    );
  }
});
