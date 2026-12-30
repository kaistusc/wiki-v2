const assert=require('node:assert/strict')
const convert=require('./format-html.cjs')
const {html,toc}=convert('<script>x</script><h2><span class="mw-headline" id="전문">전문</span></h2><a href="/wiki/Official:규칙#전문">규칙</a><table onclick="bad()"><tr><th rowspan="2" style="color:#123;background:url(abc)">제목</th></tr></table><a href="javascript:bad()">X</a><iframe></iframe>',new Map([['학부총학생회:규칙','rules']]),new Map())
assert.match(html,/<h2 id="kai-전문">/)
assert.match(html,/href="\/docs\/rules#kai-전문"/)
assert.match(html,/rowspan="2" style="color:#123"/)
assert.doesNotMatch(html,/onclick|script|iframe|url\(/)
assert.equal(toc[0].anchor,'#kai-전문')
const video=convert('{{#evu:<a rel="nofollow" class="external free" href="https://www.youtube.com/watch?v=test%7Cdimensions=300}}">link}}</a>',new Map(),new Map())
assert.match(video.html,/href="https:\/\/www.youtube.com\/watch\?v=test"/)
assert.doesNotMatch(video.html,/evu|dimensions/)
const files=new Map([['지도.png',{id:'f1',url:'/uploads/mw/a.png',type:'image/png'}]])
const figure=(cls,type,size,cap='')=>convert(`<figure class="${cls}" typeof="mw:Error ${type}"><a href="/index.php?title=파일:지도.png&action=edit&redlink=1" class="new"><span class="mw-file-element mw-broken-media" ${size}>파일:지도.png</span></a><figcaption>${cap}</figcaption></figure>`,new Map(),files).html
assert.match(figure('mw-default-size','mw:File/Thumb','data-width="180"','설명'),/<figure class="wiki-image wiki-image-thumb wiki-image-right" style="max-width:300px">.*<figcaption class="wiki-image-caption">설명/)
assert.match(figure('mw-halign-left','mw:File/Thumb','data-width="120"'),/wiki-image-left" style="max-width:120px"/)
assert.match(figure('mw-halign-none','mw:File/Thumb','data-width="562" data-height="562"'),/wiki-image-none" style="max-width:562px".*max-height:562px/)
assert.match(figure('','mw:File/Thumb','data-width="1" data-height="1"'),/max-width:300px/)
assert.doesNotMatch(figure('mw-default-size mw-halign-center','mw:File',''),/max-width:300px/)
// 프레임없음의 설명은 MediaWiki에서도 보이지 않는다
assert.doesNotMatch(figure('mw-default-size','mw:File/Frameless','data-width="180"','숨는설명'),/숨는설명|wiki-image-thumb/)
const missing=name=>`<span typeof="mw:Error mw:File"><a href="/index.php?title=${encodeURIComponent('파일:'+name)}&amp;action=edit" class="new"><span class="mw-file-element mw-broken-media">파일:${name}</span></a></span>`
const icons=convert('<p>'+missing('Disambig grey.svg')+' 안내</p>',new Map(),new Map()).html
assert.doesNotMatch(icons,/Disambig/)
assert.match(icons,/안내/)
// link= 이 있는 아이콘은 <a> 없이 글자만 나온다
assert.doesNotMatch(convert('<span typeof="mw:Error mw:File"><span><span class="mw-broken-media">파일:Green check.svg</span></span></span>',new Map(),new Map()).html,/Green/)
assert.match(convert(missing('그림.jpg'),new Map(),new Map()).html,/write\?title=/)
assert.match(convert('<a href="/index.php?title=%ED%8C%8C%EC%9D%BC:X.svg" class="new">파일:X.svg</a>',new Map(),new Map()).html,/X\.svg/)
const own=new Map([['로고.svg',{id:'1',url:'/uploads/mw/1.svg',type:'image/svg+xml'}]])
assert.match(convert(missing('로고.svg'),new Map(),own).html,/files\/1/)
// 실제 MediaWiki 출력: 설명이나 alt가 있으면 안쪽 글자는 파일 이름이 아니고 <a title>만 파일 이름이다
const broken=(name,text)=>`<a href="/wiki/x" title="파일:${name}"><span class="mw-file-element mw-broken-media">${text}</span></a>`
for(const [name,text] of [['Flag of Europe.svg','유럽 연합 기'],['Lua-logo-nolabel.svg','루아 로고']])
  assert.equal(convert(`<p><span typeof="mw:Error mw:File">${broken(name,text)}</span></p>`,new Map(),new Map()).html,'<div class="kai-import"><p></p></div>')
const captioned=convert(`<figure typeof="mw:Error mw:File/Thumb">${broken('x.svg','파일:x.svg')}<figcaption>남는 설명</figcaption></figure>`,new Map(),new Map()).html
assert.match(captioned,/<figcaption class="wiki-image-caption">남는 설명/)
assert.doesNotMatch(captioned,/x\.svg/)
assert.equal(convert(`<figure typeof="mw:Error mw:File/Thumb">${broken('x.svg','대체글')}<figcaption></figcaption></figure>`,new Map(),new Map()).html,'<div class="kai-import"></div>')
