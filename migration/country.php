<?php
// Country data pages depend on a documentation template absent from the source wiki.
function countryDataView(string $title, string $source): ?string {
    if (!str_starts_with($title,'틀:나라자료 ') || !str_contains($source,'나라자료/설명문서')) return null;
    $text = preg_replace('/<!--.*?-->/s','',$source);
    $text = preg_replace('~</?(?:onlyinclude|noinclude|includeonly)>~i','',$text);
    preg_match_all('/^\s*\|\s*([^=\n|]+?)\s*=[ \t]*([^\n]*)/m',$text,$pairs,PREG_SET_ORDER);
    $esc = static fn($s) => htmlspecialchars($s,ENT_QUOTES | ENT_SUBSTITUTE,'UTF-8');
    $country = substr($title,strlen('틀:나라자료 '));
    $flags = $details = $aliases = [];
    foreach ($pairs as [, $k, $v]) {
        $k=trim($k);
        $v=trim(preg_replace('/\}\}\s*$/','',$v));
        if ($v==='' || str_contains($v,'{{') || str_contains($v,'}}')) continue;
        if ($k==='나라이름') $country=$v;
        elseif (preg_match('/^국기그림(?:-(.+))?$/u',$k,$m)) $flags[$m[1]??'기본']=$v;
        elseif (preg_match('/^넘겨주기\d+$/',$k)) $aliases[]=$v;
        elseif (!preg_match('/^변수\d+$/',$k)) $details[$k]=$v;
    }
    $html='<h2 id="기본_정보">기본 정보</h2><table class="wikitable"><tbody><tr><th>나라이름</th><td>'.$esc($country).'</td></tr>';
    if ($aliases) $html.='<tr><th>넘겨주기</th><td>'.$esc(implode(' · ',$aliases)).'</td></tr>';
    foreach ($details as $label=>$value) $html.='<tr><th>'.$esc($label).'</th><td>'.$esc($value).'</td></tr>';
    $html.='</tbody></table>';
    if ($flags) {
        $html.='<h2 id="국기_그림">국기 그림</h2><table class="wikitable"><thead><tr><th>변수</th><th>파일명</th></tr></thead><tbody>';
        foreach ($flags as $variant=>$filename) {
            $url='https://commons.wikimedia.org/wiki/File:'.rawurlencode(str_replace(' ','_',$filename));
            $html.='<tr><th scope="row">'.$esc($variant).'</th><td><a href="'.$url.'">'.$esc($filename).'</a></td></tr>';
        }
        $html.='</tbody></table><p>파일명을 누르면 위키미디어 공용의 해당 파일 주소로 이동합니다.</p>';
    }
    return $html;
}

// A template with required arguments has no complete stand-alone expansion.
function parameterView(string $title, string $text): ?string {
    if (!str_starts_with($title,'틀:')) return null;
    preg_match_all('/\{\{\{\s*([^{}|\n]+?)(?:\||\}\}\})/u',$text,$matches);
    $keys=array_unique(array_map('trim',$matches[1]));
    if (!$keys) return null;
    $html='<h2 id="틀_매개변수">틀 매개변수</h2><p>문서에서 다음 값을 지정해 사용하는 틀입니다.</p><ul>';
    foreach ($keys as $key) $html.='<li><code>'.htmlspecialchars($key,ENT_QUOTES|ENT_SUBSTITUTE,'UTF-8').'</code></li>';
    return $html.'</ul>';
}
