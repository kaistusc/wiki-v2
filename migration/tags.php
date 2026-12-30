<?php
// Show extension tags of the source wiki without installing the extensions.
// $wiki turns wikitext into HTML. inputbox stays as text because the frontend handles it.
function tagHtml(string $tag, ?string $body, array $attrs, callable $wiki): string {
    $esc = static fn($s) => htmlspecialchars(is_scalar($s) ? (string)$s : '',ENT_QUOTES | ENT_SUBSTITUTE,'UTF-8');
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
            return $body === '\cdot' ? '·' : '<code>'.$esc($body).'</code>';
        case 'syntaxhighlight':
            return '<pre>'.$esc($body).'</pre>';
        case 'templatedata':
            $params = json_decode($body,true)['params'] ?? null;
            if (!is_array($params) || !$params) return '';
            $html = '<table class="wikitable"><tbody><tr><th>이름</th><th>설명</th><th>형식</th><th>비고</th></tr>';
            foreach ($params as $name => $param) {
                $text = $param['description'] ?? '';
                if (is_array($text)) $text = $text['ko'] ?? '';
                $html .= '<tr><td>'.$esc($name).'</td><td>'.$esc($text).'</td><td>'.$esc($param['type'] ?? '').'</td><td>'
                    .(($param['required'] ?? false) === true ? '필수' : '').'</td></tr>';
            }
            return $html.'</tbody></table>';
    }
    return '';
}

function registerTags($parser): void {
    foreach (['templatedata','mapframe','maplink','math','syntaxhighlight','imagemap'] as $tag) {
        $parser->setHook($tag,static fn($body,$attrs,$parser,$frame) =>
            tagHtml($tag,$body,$attrs,static fn($text) => $parser->recursiveTagParse($text,$frame)));
    }
}
