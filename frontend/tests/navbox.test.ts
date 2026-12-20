import assert from 'node:assert/strict';
import test from 'node:test';

import { parseNavbox } from '../lib/navbox';
import { documentLink } from '../lib/documentLink';
import { renderDesign, readDesign, serializeDesign } from '../lib/visualTemplate';
import { injectTemplates } from '../lib/templateRenderer';

const sample = `:::둘러보기
제목: 조직도
- 집행기구
  - 회장단
    - [[wiki:2|별명]]
    - 위원회
      - [[missing:복지]]
  - [[새내기]]
:::`;
void test('nested navbox keeps aliases and merges rows when embedded', async () => {
  const pages = [
    { id: 1, title: '틀:조직', path: 'nav' },
    { id: 2, title: '학생회장', path: 'chair' },
  ];
  const html = await injectTemplates('{{조직}}', pages, async () => ({
    content: sample,
    render: 'fallback',
  }));
  assert.match(html, /rowspan="3">집행기구/);
  assert.match(html, /rowspan="2">회장단/);
  assert.match(html, /href="\/docs\/chair">별명/);
  assert.match(html, /colspan="3"><p><a/);
  assert.equal(html.match(/<tr>/g)?.length, 3);
});
void test('malformed indentation and missing closing marker', () => {
  assert.ok(parseNavbox(sample.replace('  - 회장단', '   - 회장단')).error);
  assert.ok(parseNavbox(sample.slice(0, -3)).error);
  assert.deepEqual(parseNavbox('ordinary'), {});
});
void test('visual list keeps only document links and supports empty override', () => {
  const design = parseNavbox(sample).design!;
  const f = design.fields[3];
  f.documentList = true;
  f.fixed = false;
  f.body = [documentLink('가', '', 'a'), 'text', documentLink('나', '표시')].join('\n');
  const result = renderDesign(readDesign(serializeDesign(design))!);
  assert.match(result, /가<\/a> · <a [^>]*>표시/);
  assert.doesNotMatch(result, /text/);
  assert.doesNotMatch(renderDesign(design, { [f.id]: '' }), /표시/);
});
