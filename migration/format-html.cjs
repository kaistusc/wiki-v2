// Keep only passive HTML produced by the isolated MediaWiki parser.
const {parseFragment,serialize}=require('../frontend/node_modules/parse5')
const {execFileSync}=require('node:child_process')
const {createInterface}=require('node:readline')
const allowed=new Set('a abbr b bdi bdo big blockquote br caption center cite code col colgroup dd del div dl dt em figcaption figure h1 h2 h3 h4 h5 h6 hr i ins kbd li mark ol p pre q rp rt ruby s samp small span strike strong sub sup table tbody td tfoot th thead tr u ul var wbr'.split(' '))
const classes=new Set('infobox navbox navbox-inner navbox-subgroup navbox-list navbox-title navbox-group navbox-abovebelow hlist references reference mw-references-wrap wikitable mw-headline mw-cite-backlink thumb thumbinner thumbcaption gallery gallerybox gallerytext mw-halign-right mw-halign-left mw-halign-center iezoomfix'.split(' '))
const key=s=>s.trim().normalize().replaceAll('_',' ').replace(/^Official:/i,'학부총학생회:')
const decode=s=>{try{return decodeURIComponent(s)}catch{return s}}
const id=s=>'kai-'+decode(s).replace(/\s/g,'_')
const asText=n=>n.value??(n.childNodes||[]).map(asText).join('')
function convert(input,paths,files){
  const doc=parseFragment(input.replace(/\{\{#evu:\s*<a [^>]*?href="(https?:\/\/[^"<>|}]+?)(?:(?:%7C|\|)[^"]*)?"[^>]*>[^<]*<\/a>(?:[^\n<]*?\}\})?/gi,'<a href="$1">회의 영상 보기</a>'))
  const toc=[]
  function clean(parent){
    parent.childNodes=parent.childNodes.flatMap(n=>{
      if(n.nodeName==='#text')return [n]
      if(n.namespaceURI!=='http://www.w3.org/1999/xhtml'||!allowed.has(n.tagName))return []
      const a=Object.fromEntries(n.attrs.map(x=>[x.name,x.value]))
      if(/(?:^| )(?:mw-editsection|navbar|mw-empty-elt|toc|mw-collapsible-toggle)(?: |$)/.test(a.class||''))return []
      // ponytail: 업로드 안 된 SVG(공용 아이콘)만 숨긴다. PNG·JPG 예시 그림은 빨간 링크로 남음.
      if(a.typeof?.includes('mw:Error')&&a.typeof.includes('mw:File')){
        // 설명이나 alt가 있으면 안쪽 글자는 파일 이름이 아니라서 <a title>을 먼저 본다
        const title=n.childNodes.find(x=>x.tagName==='a')?.attrs.find(x=>x.name==='title')?.value
        const svg=(title??asText(n)).trim().match(/^(?:파일|File):(.*\.svg)$/i)
        if(svg&&!files.has(key(svg[1]))){
          const caption=/mw:File\/(?:Thumb|Frame)(?: |$)/.test(a.typeof)&&n.childNodes.find(x=>x.tagName==='figcaption'&&asText(x).trim())
          if(!caption)return []
          n.childNodes=[caption]
        }
      }
      n.attrs=[]
      function put(name,value){n.attrs.push({name,value})}
      const cls=(a.class||'').split(/\s+/).filter(c=>classes.has(c))
      if(cls.length)put('class',cls.join(' '))
      if(a.id)put('id',id(a.id))
      if(a.typeof?.includes('mw:File'))n.isFile=true
      if(a.title)put('title',a.title)
      if(a.scope&&/^(row|col|rowgroup|colgroup)$/.test(a.scope))put('scope',a.scope)
      for(const k of ['colspan','rowspan','start'])if(/^\d{1,5}$/.test(a[k]))put(k,a[k])
      const styles=[]
      for(const pair of (a.style||'').split(';')){
        const [prop,value]=pair.split(':').map(s=>s.trim().toLowerCase())
        if(!value)continue
        if(/^(color|background-color|background)$/.test(prop)&&/^#[a-f0-9]{3,8}$/.test(value))styles.push(prop+':'+value)
        if(prop==='text-align'&&/^(left|right|center|justify)$/.test(value))styles.push(prop+':'+value)
        if(prop==='vertical-align'&&/^(top|middle|bottom)$/.test(value))styles.push(prop+':'+value)
        if(prop==='font-weight'&&/^(bold|[4-8]00)$/.test(value))styles.push(prop+':'+value)
      }
      let maxHeight=0
      if(n.isFile){
        const kind=a.typeof.match(/mw:File\/(\w+)/)?.[1]
        const framed=kind==='Thumb'||kind==='Frame'
        const sizeOf=x=>x.attrs?.some(k=>k.name==='data-width'||k.name==='data-height')?x:(x.childNodes||[]).map(sizeOf).find(Boolean)
        const data=Object.fromEntries((sizeOf(n)?.attrs||[]).map(x=>[x.name,x.value]))
        // mw-default-size의 data-width는 MediaWiki 기본값(180)이라 쓰지 않는다
        const size=k=>!/(?:^| )mw-default-size(?: |$)/.test(a.class||'')&&/^\d{1,4}$/.test(data[k])?Number(data[k]):0
        let width=size('data-width');maxHeight=size('data-height')
        if((kind==='Thumb'||kind==='Frameless')&&width<16&&maxHeight<16){width=300;maxHeight=0}
        const position=cls.find(c=>c.startsWith('mw-halign-'))?.slice(10)||(a.class?.split(/\s+/).includes('mw-halign-none')?'none':framed?'right':'')
        const names=[...cls,'wiki-image',framed&&'wiki-image-thumb',position&&'wiki-image-'+position].filter(Boolean)
        n.attrs=n.attrs.filter(x=>x.name!=='class')
        n.attrs.unshift({name:'class',value:names.join(' ')})
        if(width)styles.push('max-width:'+width+'px')
        // 설명은 섬네일·프레임에만 보인다
        n.childNodes=n.childNodes.filter(x=>x.tagName!=='figcaption'||framed&&(asText(x).trim()||x.childNodes.some(c=>c.tagName)))
        for(const x of n.childNodes)if(x.tagName==='figcaption')x.isCaption=true
      }
      if(n.isCaption){n.attrs=n.attrs.filter(x=>x.name!=='class');put('class','wiki-image-caption')}
      if(styles.length)put('style',styles.join(';'))
      if(n.tagName==='a'&&a.href){
        const h=a.href.trim()
        if(h.startsWith('#'))put('href','#'+id(h.slice(1)))
        else if(/^https?:\/\//i.test(h)&&!/^https?:\/\/localhost[/:]/i.test(h)){
          put('href',h);put('rel','noopener noreferrer')
        }else if(h.startsWith('/wiki/')||h.startsWith('/index.php?')||h.startsWith('/w/index.php?')){
          const u=new URL(h,'http://localhost')
          const title=key(u.searchParams.get('title')||decode(u.pathname.slice(6)))
          const file=files.get(title.replace(/^(파일|File):/i,''))
          if(file&&/^(파일|File):/i.test(title)){
            put('href','/files/'+file.id)
            if(/^image\/(jpeg|gif|png|webp)$/.test(file.type)&&/^\/uploads\/mw\/[a-z0-9.-]+$/.test(file.url)&&(parent.isFile||/mw-file|thumb|new/.test(a.class||''))){
              const img=parseFragment('<img loading="lazy">').childNodes[0]
              img.attrs.push({name:'src',value:file.url},{name:'alt',value:title.slice(3)})
              img.parentNode=n;n.childNodes=[img];return [n]
            }
          }else if(paths.has(title)){
            put('href','/docs/'+paths.get(title).split('/').map(encodeURIComponent).join('/')+(u.hash?'#'+id(u.hash.slice(1)):''))
          }else if(title)put('href','/write?title='+encodeURIComponent(title))
        }
      }
      if(/^h[1-6]$/.test(n.tagName)){
        const inner=n.childNodes.find(x=>x.attrs?.some(k=>k.name==='class'&&k.value==='mw-headline'))
        const anchor=inner?.attrs?.find(k=>k.name==='id')
        if(anchor&&!a.id){put('id',id(anchor.value));inner.attrs=inner.attrs.filter(k=>k!==anchor)}
        const href=n.attrs.find(x=>x.name==='id')?.value
        if(href)toc.push({title:asText(n).trim(),anchor:'#'+href,children:[]})
      }
      clean(n)
      if(maxHeight){
        const image=x=>x.tagName==='img'?x:(x.childNodes||[]).map(image).find(Boolean)
        image(n)?.attrs.push({name:'style',value:'max-height:'+maxHeight+'px'})
      }
      return [n]
    })
  }
  clean(doc)
  return {html:'<div class="kai-import">'+serialize(doc)+'</div>',toc}
}
module.exports=convert
if(require.main===module){
  const query=sql=>execFileSync('docker',['exec','kai-preview-db','psql','-XqAt','-U','postgres','-d','preview','-c',sql],{encoding:'utf8',maxBuffer:8000000}).trim().split('\n').map(x=>JSON.parse(x))
  const paths=new Map(query('select json_build_array(title,path) from pages').map(([t,p])=>[key(t),p]))
  const files=new Map(query("select json_build_array(original_name,id,url,mime_type) from uploads").map(([t,id,url,type])=>[key(t),{id,url,type}]))
  const line=s=>s.replaceAll('\\','\\\\').replaceAll('\n','\\n').replaceAll('\r','\\r').replaceAll('\t','\\t')
  createInterface({input:process.stdin}).on('line',s=>{
    const [pid,raw,errors]=JSON.parse(s)
    if(errors)return
    const {html,toc}=convert(raw,paths,files)
    console.log([pid,line(html),line(JSON.stringify(toc))].join('\t'))
  })
}
