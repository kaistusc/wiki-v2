// Run on stdin in kai-preview-wiki or memberwiki only. Use its configured renderer modules.
const path = require('path')
const _ = require('lodash')
const cheerio = require('cheerio')
if (!['preview@kai-preview-db','participation@memberdb'].includes(process.env.DB_NAME+'@'+process.env.DB_HOST)) throw Error('Wrong database')
global.WIKI = {
  ROOTPATH:process.cwd(), SERVERPATH:path.resolve('server'), IS_MASTER:false, IS_DEBUG:false,
  INSTANCE_ID:'local-preview', Error:require('./server/helpers/error'), configSvc:require('./server/core/config')
}
WIKI.configSvc.init()
WIKI.logger=require('./server/core/logger').init('PREVIEW')
async function main(){
  WIKI.models=require('./server/core/db').init()
  await WIKI.configSvc.loadFromDb()
  await WIKI.configSvc.applyFlags()
  await WIKI.models.renderers.fetchDefinitions()
  const pipeline=await WIKI.models.renderers.getRenderingPipeline('markdown')
  if(!pipeline.length) throw Error('No renderer')
  const db=WIKI.models.knex
  const pages=await db('pages').select('id').whereNull('render').where('id','>=',100000).orderBy('id')
  console.log('pending',pages.length)
  let done=0
  for(const {id} of pages) {
    const page=await WIKI.models.pages.getPageFromDb(id)
    let input=page.content
    for(const core of pipeline){
      const renderer=require('./server/modules/rendering/'+_.kebabCase(core.key)+'/renderer.js')
      input=await renderer.render.call({config:core.config,children:core.children,page,input})
    }
    const $=cheerio.load(input)
    const toc=[], stack=[]
    $('h1,h2,h3,h4,h5,h6').each((i,el)=>{
      const depth=Number(el.name.slice(1))
      const node={title:$(el).clone().find('.toc-anchor').remove().end().text().trim(),anchor:$(el).find('.toc-anchor').attr('href'),children:[]}
      while(stack.length && stack[stack.length-1].depth>=depth) stack.pop()
      const items=stack.length ? stack[stack.length-1].node.children : toc
      items.push(node)
      stack.push({node,depth})
    })
    await db('pages').where({id}).whereNull('render').update({render:input,toc:JSON.stringify(toc)})
    if(++done%500===0) console.log('rendered',done)
  }
  console.log('finished',done)
}
main().then(()=>process.exit(0)).catch(e=>{console.error(e.stack.slice(0,600));process.exit(1)})
