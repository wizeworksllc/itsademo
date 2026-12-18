import {setupBrands} from './brands.mjs'
import {bundle,loadKit,useWorkspaceBrands} from './brand-kit.mjs'
import {readEditable,toScenario} from './model.mjs'
import {download} from './download.mjs'
import {workspaceCuts} from './workspace-cuts.mjs'

const $=id=>document.getElementById(id)
const status=message=>{$('status').textContent=message}
const link=/^#([a-f0-9-]{36})\/([a-f0-9-]{36})(?:\/(tools|assemble|review)(?:\/([a-f0-9-]{36}))?)?$/.exec(location.hash)
let closed=false
function leave(){
 closed=true
 document.body.hidden=true
 location.replace('/')
}
new BroadcastChannel('itsademo-platform').onmessage=leave
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})

async function mount(){
 if(!link)throw Error('Open a scenario from Workspace to choose its videos and brand.')
 const [,space,project,route,jobId]=link
 const base='/workspace#'+space+'/'+project
 async function post(path,body={}){
  const res=await fetch('/v1/'+path,{method:'POST',headers:{'Content-Type':'application/json',
   'X-Itsademo':'preview','X-Workspace':space,'X-Project':project},body:JSON.stringify(body),signal:AbortSignal.timeout(60000)})
  if(res.status===401)return leave()
  const data=await res.json()
  if(!res.ok)throw Error(data.error||'Unable to load the scenario.')
  return data
 }
 const data=await post('projects/open')
 if(closed)return
 sessionStorage.setItem('space',space)
 sessionStorage.setItem('project',project)
 const encode=value=>JSON.stringify(value,null,2)+'\n'
 $('workspace-name').textContent=data.workspace
 $('record').href=base+'/edit'
 document.querySelector('h1').textContent=data.draft.name
 const library={}
 useWorkspaceBrands(id=>post('brands/open',{id}))
 function showBrand(){
  const {brand,scenes}=data.draft
  $('brand-name').textContent=brand?.name||'Using the default ItsaDemo! brand.'
  $('detach').hidden=!brand
  const gated=scenes.some(scene=>scene.steps.some(s=>s.action==='signIn'))
  $('script-file').hidden=gated
  $('copy-script').hidden=gated||!!brand
  if(gated)$('export-note').textContent='This scenario includes private sign-in. Save the project and use the browser extension to record it.'
  $('script-file').lastChild.textContent=brand?'Download CLI bundle':'Download CLI script'
 }
 let saving=false
 async function changeBrand(draft){
  if(saving)throw Error('Wait for the previous change to finish.')
  saving=true
  try{
   const saved=await post('projects/update',{version:data.version,draft,checkpoint:true})
   data.draft=draft
   data.version=saved.version
   showBrand()
   status('Saved version '+saved.version+' in '+data.workspace+'.')
  }finally{saving=false}
 }
 const brands=setupBrands({library,active:()=>data.draft,download,
  async publish(selected,kit){
   const previous=library.brands.some(b=>b.id===selected)?selected:null
   Object.assign(library,await post(kit?'brands/save':'brands/remove',{version:library.version,previous,kit}))
  },
  apply:(brand,defaults)=>changeBrand({...data.draft,...defaults,brand})
 })
 function action(id,handler){
  $(id).onclick=async()=>{
   $(id).disabled=true
   status('')
   try{await handler()}catch(e){status(e.message)}finally{$(id).disabled=false}
  }
 }
 action('brand-library',async()=>{
  Object.assign(library,await post('brands/library'))
  brands()
 })
 action('detach',()=>{
  const {brand,...draft}=data.draft
  return changeBrand(draft)
 })
 action('project-file',async()=>{
  const {brand,...fields}=data.draft
  const project=readEditable(fields)
  download('demo.itsademo.json',encode(brand?{format:'itsademo.project.v2',project,brand:await loadKit(brand)}:project))
 })
 action('script-file',async()=>{
  if(data.draft.brand)download('demo.zip',await bundle(data.draft))
  else download('demo.json',encode(toScenario(data.draft)))
 })
 action('copy-script',async()=>{
  await navigator.clipboard.writeText(encode(toScenario(data.draft)))
  status('CLI script copied.')
 })
 showBrand()
 status('')
 $('tools').hidden=false
 await workspaceCuts({space,project,projectDraft:()=>structuredClone(data.draft),
  route:route==='tools'?null:route,jobId,closed:()=>closed,leave,
  flush:async()=>{
   if(saving||data.version!==(await post('projects/version')).version){
    status('The scenario changed. Reload this page before continuing.')
    return false
   }
   return true
  },afterExport:()=>location.assign(base+'/queue')})
}
mount().catch(e=>status(e.message))
