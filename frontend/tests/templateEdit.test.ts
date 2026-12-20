import assert from 'node:assert/strict';
import test from 'node:test';

import { editableTemplate, templateSource } from '../lib/templateEdit';
import { renderDesign, serializeDesign, readDesign } from '../lib/visualTemplate';

void test('navbox editor preserves source and list changes across tabs', () => {
  const body =
    ':::둘러보기\n제목: 조직도\n\n- 집행기구\n  - [[회장]] ([[대행]])\n  - 위원회\n    - [[복지위원회:복지]] · [[문화]]\n:::';
  const d = editableTemplate(body).design!;
  assert.equal(templateSource(body, d), body);
  assert.equal(d.fields[2].documentList, undefined);
  const list = d.fields.at(-1)!;
  assert.ok(list.documentList);
  list.body = list.body.split('\n').reverse().join('\n');
  const source = templateSource(body, readDesign(serializeDesign(d))!);
  assert.equal(
    source,
    body.replace('[[복지위원회:복지]] · [[문화]]', '[[문화]] · [[복지위원회:복지]]')
  );
  assert.equal(renderDesign(editableTemplate(source).design!), renderDesign(d));
  d.dark = true;
  assert.ok(readDesign(templateSource(body, d))?.dark);
});
void test('free-form markdown retains editable source and visual settings', () => {
  const body = '**{{{이름|예시}}}** [[문서]]';
  const d = editableTemplate(body).design!;
  d.fields[0].body += ' 추가';
  assert.equal(templateSource(body, d), body + ' 추가');
  d.position = '오른쪽';
  const visual = templateSource(body, d);
  assert.equal(editableTemplate(visual).design?.position, '오른쪽');
  assert.ok(editableTemplate(':::둘러보기\n제목: X').error);
});
