<?php
// Show extension tags of the source wiki without installing the extensions.
// $wiki turns wikitext into HTML. inputbox stays as text because the frontend handles it.
function tagHtml(string $tag, ?string $body, array $attrs, callable $wiki): string {
    $esc = static fn($s) => htmlspecialchars(is_scalar($s) ? (string)$s : '',ENT_QUOTES | ENT_SUBSTITUTE,'UTF-8');
    // The parser would turn a new line that starts with *, # or : into a list.
    $line = static fn($s) => preg_replace('/\s+/u',' ',$esc($s));
    $body = trim($body ?? '',"\n");
    switch ($tag) {
        case 'mapframe':
        case 'maplink':
            $lat = trim($attrs['latitude'] ?? '');
            $lon = trim($attrs['longitude'] ?? '');
            $zoom = trim($attrs['zoom'] ?? '');
            if (!is_numeric($lat) || !is_numeric($lon)) return '';
            if (!is_numeric($zoom)) $zoom = '18';
            if ($tag === 'maplink') return "$lat, $lon";
            return $wiki("[https://www.openstreetmap.org/?mlat=$lat&mlon=$lon#map=$zoom/$lat/$lon 지도에서 보기]");
        case 'math':
            $body = trim($body);
            return $body === '\cdot' ? '·' : '<code>'.$line($body).'</code>';
        case 'syntaxhighlight':
            return '<pre>'.$esc($body).'</pre>';
        case 'templatedata':
            $params = json_decode($body,true)['params'] ?? null;
            if (!is_array($params) || !$params) return '';
            $html = '<table class="wikitable"><tbody><tr><th>이름</th><th>설명</th><th>형식</th><th>비고</th></tr>';
            foreach ($params as $name => $param) {
                $text = $param['description'] ?? '';
                if (is_array($text)) $text = $text['ko'] ?? '';
                $html .= '<tr><td>'.$line($name).'</td><td>'.$line($text).'</td><td>'.$line($param['type'] ?? '').'</td><td>'
                    .(($param['required'] ?? false) === true ? '필수' : '').'</td></tr>';
            }
            return $html.'</tbody></table>';
    }
    return '';
}

function registerTags($parser): void {
    foreach (['templatedata','mapframe','maplink','math','syntaxhighlight','imagemap'] as $tag) {
        $parser->setHook($tag,static function ($body,$attrs,$parser,$frame) use ($tag) {
            // {{#tag:}} passes placeholders for nowiki and other tags. Restore nowiki text and drop the rest.
            $strip = $parser->getStripState();
            $plain = static fn($s) => $strip->killMarkers($strip->replaceNoWikis((string)$s,
                static fn($text) => html_entity_decode($text,ENT_QUOTES | ENT_HTML5,'UTF-8')));
            return tagHtml($tag,$plain($body),array_map($plain,$attrs),static fn($text) => $parser->recursiveTagParse($text,$frame));
        });
    }
}
