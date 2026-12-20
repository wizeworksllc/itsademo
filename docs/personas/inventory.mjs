// From the repo root. Read source only. No services or credentials required.
import {readFileSync,writeFileSync,readdirSync} from 'node:fs'
import assert from 'node:assert/strict'
const read = f => readFileSync(f,'utf8').replaceAll('\r','')
// Inventory labels are plain Markdown text. Never emit raw tag delimiters.
const clean = t => t.split(/<[^<>]*>/).join('').replaceAll('&amp;','&')
  .replaceAll('<','&lt;').replaceAll('>','&gt;').trim()
const rows = new Map()
function add(group,key,title) {
  assert(title && !rows.has(key) && !/[|\n]/.test(title+key), 'Missing or duplicate screen '+key)
  rows.set(key,{group,title:clean(title)})
}
function match(source,pattern) {
  const result=source.match(pattern)
  assert(result,'Review screen extractor for '+pattern)
  return result[1]
}
const web = f=>read('web/public/'+f)
const app = f=>read('platform/'+f)
const desk=app('desk.mjs'), html=app('desk.html'), local=web('local-workspace.html')
const cuts=web('production-dialogs.html'), editor=app('scenario-editor.mjs')
const title = source=>match(source,/<title>([^<]+)<\/title>/)
for(const [,route,file] of read('web/server.mjs').matchAll(/\['(\/[^']*)',\s*'public\/([^']+\.html)'\]/g)){
  const isLocal=['local-workspace.html','player.html'].includes(file)
  add(isLocal?'Local library':'Website', '4174'+route,title(web(file)))
}
for(const [,route,file] of app('dev.mjs').matchAll(/\['(\/[^']*)',\s*'([^']+\.html)'\]/g)){
  if(file.startsWith('../web/public/')){assert(rows.has('4174'+route));continue}
  if(route==='/workspace/tools'||route==='/')continue // Redirect and the account form split below.
  add('Workspace entry','4175'+route,title(app(file)))
}
for(const [,mode,label] of match(app('access.mjs'),/const modes=\{([^}]+)\}/).matchAll(/(\w+):\['([^']+)'/g))
  add('Account','4175/ · '+mode,label)
const routes=match(desk,/const routes=\{([^}]+)\}/)
const labels=new Map([...match(desk,/const title=(page===.+)/).matchAll(/page==='(\w+)'\?'([^']+)'/g)].filter(x=>x[2].includes(' ')).map(x=>x.slice(1)))
for(const [,page] of routes.matchAll(/(\w+):'/g))add('Sidebar','/workspace · '+page,labels.get(page)||page)
const library=match(desk,/tabs\('tab',app\?(.+?),detail\)/)
for(const [i,part] of library.split(':').entries()){
  const group=['Applications','Scenarios'][i]
  for(const [,name] of part.matchAll(/'([^']+)'/g))add('Library panes',group+' · '+name,name)
}
const modes=match(editor,/<div class="tabs">(.+?)<\/div>/)
for(const [,a,b] of modes.matchAll(/(?:\btab\('([^']+)'|data-ed="mode:([^"]+)")/g))
  add('Scenario editor','edit · '+(a||b),a||b)
// The extension popup and the editor are different windows with different controls.
// Merge identical review panels and leave transient connection progress to their parent.
const tab=app('tab-authoring.mjs')
const capture=match(tab,/const title=\{([^}]+)\}\[state\]/)
for(const [,state,label] of capture.matchAll(/(\w+):'([^']+)'/g)){
  if(state==='opening'||state==='ended')continue
  add('Linked tab in editor','tab · '+state,label)
}
const playback=match(tab,/<strong>\$\{running\?([^}]+)\}<\/strong>/)
for(const [,label] of playback.matchAll(/'([^']+)'/g))
  add('Linked tab in editor','tab · '+label,label)
const popup=match(read('extension/popup.js'),/textContent=\{([^}]+)\}\[state\]/)
for(const [,state,label] of popup.matchAll(/(\w+):'([^']+)'/g))
  add('Browser recorder','popup.html · '+state,label)
for(const [,label] of match(desk,/<h2 id="startTitle">(.+?)<\/h2>/).matchAll(/'([^']+)'/g))
  add('Workspace entry','Home · '+label,label)
const modules=readdirSync('platform').filter(f=>/^(desk(-\w+)?|scenario-editor|tab-authoring)\.mjs$/.test(f)&&!f.includes('check')).sort()
for(const f of modules){
  const source=app(f)
  // Inline confirmations are states of the parent workflow.
  for(const [,args] of source.matchAll(/\bask\(([^,\n]+),/g)){
    if(!args.includes("'")||args.includes('+')||args.includes('preview?'))continue
    for(const [,label] of args.matchAll(/'([^']+)'/g)){
      if(/^(Delete |Cancel this|Run on )/.test(label))continue
      add('Workspace dialogs',f.split('.')[0]+' · '+label,label)
    }
  }
  for(const [,name] of source.matchAll(/<h2 id="question">([^<$]+)<\/h2>/g))
    add('Workspace dialogs',f.split('.')[0]+' · '+name,name)
}
for(const [file,group,tag] of [[html,'Workspace dialogs','desk'],[local,'Local library','local'],[web('index.html'),'Website','site'],[cuts,'Video and brand tools','tools']]){
  for(const [,id,body] of file.matchAll(/<dialog id="([^"]+)"[^>]*>([\s\S]*?)<\/dialog>/g)){
    if(['confirm','prompt','storage-confirm'].includes(id))continue
    let label=clean(match(body,/<h2[^>]*>(.*?)<\/h2>/))
    if(!label&&id==='capture')label='Depends on the open recording'
    if(id==='assembly')label+=' / '+match(app('workspace-cuts.mjs'),/assembly-heading'\).textContent='([^·]+) ·/)
    if(id==='brands')label+=' / '+match(app('desk-tools.mjs'),/brand-heading'\).textContent=draft\?'[^']+':'([^']+)'/)
    add(group,tag+' · #'+id,label)
  }
  for(const [,kind,body] of file.matchAll(/role="group" aria-label="(Show files|Viewer|Review details|Link type|Assembly controls|Preview version|Preview card)"[^>]*>([\s\S]+?)<\/div>/g)){
    for(const [,id,label] of body.matchAll(/<button (?:id|data-view)="([^"]+)"[^>]*>(.*?)<\/button>/g)){
      const name=id==='ann-tab'?match(web('assembly.mjs'),/ann-tab'\).lastChild.textContent='([^']+)'/):clean(label)
      add(group,kind+' · '+id,name)
    }
  }
}
for(const [file,id] of [['desk-review.mjs','review-title'],['workspace-cuts.mjs','masked-title']]){
  const label=match(app(file),new RegExp('<h2 id="'+id+'">(.*?)</h2>'))
  add('Playback', 'review · #'+id,label.startsWith('$')?'Depends on the open recording':label)
}
for(const file of readdirSync('extension').filter(f=>f.endsWith('.html')).sort())
  add('Browser recorder','extension/'+file,title(read('extension/'+file)))
for(const [,label] of read('extension/review.js').matchAll(/title.textContent='([^']+)'/g))
  add('Browser recorder','review.html · '+label,label)
for(const [,label] of read('src/checkpoint.html').matchAll(/<h1[^>]*>([^<]+)<\/h1>/g))
  add('CLI checkpoints','checkpoint · '+label,label)

const path='docs/personas/rating.md'
const previous=read(path)
const marker='<!-- inventory -->'
assert(previous.includes(marker))
const scores=new Map()
for(const line of previous.split(marker)[1].split('\n')){
  if(!line.startsWith('| ')||line.startsWith('| Screen |')||line.startsWith('| ---'))continue
  const [,key,...cells]=line.slice(1,-1).split('|').map(s=>s.trim())
  assert(cells.length===4 && !scores.has(key),'Check Markdown row '+line)
  scores.set(key,cells)
}
const missing=[...scores.keys()].filter(key=>!rows.has(key))
assert(!missing.length,'Review removed keys and archive their history before updating: '+missing.join(', '))
const groups=Object.groupBy([...rows],([,row])=>row.group)
let scored=0,aboveTarget=0
const pending=[]
const sections=[]
for(const [name,items] of Object.entries(groups)){
  sections.push('','### '+name+' · '+items.length,'','| Screen | Key | Design | Ease | Gap to 10 | Persona |','| --- | --- | --- | --- | --- | --- |')
  for(const [key,{title}] of items){
    const cells=scores.get(key)||['—','—','—','—']
    const [design,ease,gap,who]=cells
    if(design!=='—'||ease!=='—'){
      const valid=/^(?:[1-9]|10)(?: → (?:[1-9]|10))*$/
      assert(valid.test(design)&&valid.test(ease)&&gap&&gap!=='—'&&/P\d\d/.test(who),'Incomplete rating for '+key)
      scored++
      const [d,e]=[design,ease].map(cell=>Number(cell.split(' → ').at(-1)))
      if(Math.min(d,e)>9)aboveTarget++
      else pending.push({key,d,e,gap})
    }
    sections.push('| '+[title,key,...cells].join(' | ')+' |')
  }
}
const head=previous.split(marker)[0].replace(/Scored so far: \d+ of \d+ screens/,'Scored so far: '+scored+' of '+rows.size+' screens')
  .replace(/Above 9 on both axes: \d+ of \d+ screens/,'Above 9 on both axes: '+aboveTarget+' of '+rows.size+' screens')
const next=head+marker+'\n'+sections.join('\n')+'\n'
if(process.argv.includes('--write'))writeFileSync(path,next)
else assert.equal(previous===next,true,'Screen register changed. Review, then regenerate with --write.')
console.log(scored+' of '+rows.size+' screens across '+sections.filter(x=>x.startsWith('### ')).length+' groups')
console.log(aboveTarget+' above 9 for both design and ease, '+pending.length+' below target, '+(rows.size-scored)+' unscored')
if(process.argv.includes('--below-target')){
  pending.sort((a,b)=>Math.min(a.d,a.e)-Math.min(b.d,b.e)||a.d+a.e-b.d-b.e)
  for(const {key,d,e,gap} of pending)console.log(d+'/'+e+'  '+key+'  '+gap)
}
