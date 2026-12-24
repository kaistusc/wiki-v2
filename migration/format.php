<?php
// Run via maintenance/run.php eval on the private SQLite instance.
$base = '/tmp/kai/';
$parser = MediaWiki\MediaWikiServices::getInstance()->getParser();
$options = MediaWiki\Parser\ParserOptions::newFromAnon();
$files = fopen($base.'source.jsonl', 'r');
$out = fopen($base.'output.jsonl', 'w');
$bad = 0;
$count = 0;
while (($line = fgets($files)) !== false) {
    [$id, $name, $text] = json_decode($line, true, 512, JSON_THROW_ON_ERROR);
    if (getenv('SAMPLE') && !in_array($id, [298,4259]) && !str_contains($text, '{{안건 칸')) continue;
    try {
        $title = MediaWiki\Title\Title::newFromText($name);
        $result = $parser->parse($text, $title, $options);
        $html = $result->getText(['allowTOC'=>false, 'enableSectionEditLinks'=>false]);
        $errors = substr_count($html, 'scribunto-error') + substr_count($html, 'class="error');
        fwrite($out, json_encode([$id, $html, $errors], JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR)."\n");
        if ($errors) $bad++;
        if (getenv('SAMPLE')) echo $id." ".strlen($html)." bytes, errors ".$errors."\n";
    } catch (Throwable $ex) {
        $bad++;
        echo $id.' '.substr($ex->getMessage(),0,180)."\n";
    }
    $count++;
    if ($count%100===0) echo "Processed $count; review $bad\n";
    if (getenv('SAMPLE') && $count>5) break;
}
fclose($out);
echo "Finished $count; review $bad\n";
