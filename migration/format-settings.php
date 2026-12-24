<?php
// Only for the isolated parser container. Include after installing the empty SQLite wiki.
$wgExtraNamespaces[100]='학부총학생회';
$wgExtraNamespaces[101]='학부총학생회토론';
$wgNamespaceAliases['Official']=100;
$wgNamespaceAliases['프로젝트']=4;
$wgMetaNamespace='프로젝트';
foreach([0,4,10,12,14,100] as $num) $wgNamespacesWithSubpages[$num]=true;
$wgArticlePath='/wiki/$1';
$wgJobRunRate=0;
wfLoadExtension('ParserFunctions');
wfLoadExtension('Cite');
wfLoadExtension('Scribunto');
$wgScribuntoDefaultEngine='luastandalone';
$wgScribuntoEngineConf['luastandalone']['luaPath']='/tmp/kai/usr/bin/lua5.1';
