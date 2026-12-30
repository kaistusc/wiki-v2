<?php
require __DIR__.'/tags.php';
function same($got, $want) { if ($got !== $want) { fwrite(STDERR, "got  $got\nwant $want\n"); exit(1); } }
$wiki = fn($s) => "[$s]";
$at = ['latitude'=>'36.3742','longitude'=>'127.3657','zoom'=>'18'];
same(tagHtml('mapframe', '', $at, $wiki),
  '[[https://www.openstreetmap.org/?mlat=36.3742&mlon=127.3657#map=18/36.3742/127.3657 지도에서 보기]]');
same(tagHtml('maplink', '', $at, $wiki), '36.3742, 127.3657');
same(tagHtml('mapframe', '', ['latitude'=>'x"','longitude'=>'1'], $wiki), '');
same(tagHtml('math', '\cdot', [], $wiki), '·');
same(tagHtml('math', 'a<b', [], $wiki), '<code>a&lt;b</code>');
same(tagHtml('syntaxhighlight', "\n1 < 2\n", [], $wiki), '<pre>1 &lt; 2</pre>');
same(tagHtml('imagemap', 'File:a.png', [], $wiki), '');
$table = tagHtml('templatedata', '{"params":{"강의명":{"type":"string","required":true,"description":"<script>x</script>"},"학과":{"description":null}}}', [], $wiki);
same(str_contains($table, '<script'), false);
same(str_contains($table, '<tr><td>강의명</td><td>&lt;script&gt;x&lt;/script&gt;</td><td>string</td><td>필수</td></tr>'), true);
same(str_contains($table, '<tr><td>학과</td><td></td><td></td><td></td></tr>'), true);
same(tagHtml('templatedata', '{깨짐', [], $wiki), '');
same(tagHtml('templatedata', '{"params":{}}', [], $wiki), '');
same(tagHtml('math', "a\n* b\n  c", [], $wiki), '<code>a * b c</code>');
same(tagHtml('syntaxhighlight', "a\n\n* b", [], $wiki), "<pre>a\n\n* b</pre>");
same(str_contains(tagHtml('templatedata', '{"params":{"a":{"description":"b\n* c\n\n d"}}}', [], $wiki), '<td>b * c d</td>'), true);
echo "ok\n";
