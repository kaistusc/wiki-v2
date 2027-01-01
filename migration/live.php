<?php
require_once __DIR__.'/country.php';
require_once __DIR__.'/tags.php';
// Only data crosses stdin. Never evaluate page content as PHP or load user-supplied Lua.
[$pages,$overrides]=json_decode(file_get_contents(getenv('KAI_INPUT')),true,512,JSON_THROW_ON_ERROR);
$parser=MediaWiki\MediaWikiServices::getInstance()->getParser();
registerTags($parser);
$options=MediaWiki\Parser\ParserOptions::newFromAnon();
$deps=[];
$options->setTemplateCallback(static function ($title,$parser) use (&$deps,$overrides) {
    $result=MediaWiki\Parser\Parser::statelessFetchTemplate($title,$parser);
    $name=$title->getPrefixedText();
    $final=($result['finalTitle']??$title)->getPrefixedText();
    $deps[$name]=true;
    $deps[$final]=true;
    if (isset($overrides[$final])) $result['text']=$overrides[$final];
    if (isset($overrides[$name])) $result['text']=$overrides[$name];
    return $result;
});
foreach ($pages as [$id,$name,$text]) {
    $deps=[];
    try {
        $title=MediaWiki\Title\Title::newFromText($name);
        $html=countryDataView($name,$text) ?? $parser->parse($text,$title,$options)->getText(['allowTOC'=>false,'enableSectionEditLinks'=>false]);
        $errors=substr_count($html,'scribunto-error')+substr_count($html,'class="error');
        if ($errors || str_contains($html,'&lt;onlyinclude&gt;')) {
            $parameters=parameterView($name,$text);
            if ($parameters !== null) {
                $html=$parameters;
                $errors=0;
            }
        }
        echo json_encode([$id,$html,$errors,array_keys($deps)],JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR)."\n";
    } catch (Throwable $e) {
        fwrite(STDERR,$id.' '.substr($e->getMessage(),0,120)."\n");
        exit(1);
    }
}
