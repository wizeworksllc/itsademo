import {setupBrands} from './brands.mjs'
import {bundle,loadKit,useWorkspaceBrands} from './brand-kit.mjs'
import {readEditable,toScenario} from './model.mjs'
import {download} from './download.mjs'

import {ic} from './desk-ui.mjs'

export function mountTools({data,post,project,present}){
 const main=document.getElementById('main')
 main.innerHTML=`<div class="tools-main">
  <p role="status" id="status"></p>
  <div id="tools">
    <div><h2 id="tools-name"></h2><button class="btn secondary" id="record">${ic("back")} Back to scenario</button></div>
    <section><h3>Brand</h3><p id="brand-name"></p>
      <div><button id="brand-library" class="btn secondary">${ic("frame")}Manage brands</button>
      <button id="detach" class="btn secondary">Remove from scenario</button></div>
    </section>
    <section><h3>Export scenario</h3><p id="export-note">Download an editable project or a script for the CLI. Files include the website address and text entered in your steps.</p>
      <div><button id="project-file" class="btn secondary">${ic("download")}Save project file</button>
      <button id="script-file" class="btn secondary">${ic("download")}Download CLI script</button>
      <button id="copy-script" class="btn secondary">${ic("copy")}Copy script</button></div>
    </section>
  </div>
</div>`
 const $=id=>main.querySelector('#'+id)
 const status=message=>{$('status').textContent=message}
 const encode=value=>JSON.stringify(value,null,2)+'\n'
 $('record').dataset.act='edit:'+project
 $('tools-name').textContent=data.draft.name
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
 const brands=setupBrands({present,library,active:()=>data.draft,download,
  async publish(selected,kit){
   const previous=library.brands.some(b=>b.id===selected)?selected:null
   Object.assign(library,await post(kit?'brands/save':'brands/remove',{version:library.version,previous,kit}))
  },
  apply:(brand,defaults)=>changeBrand({...data.draft,...defaults,brand})
 })
 let pending=0
 function action(id,handler){
  $(id).onclick=async()=>{
   pending++
   $(id).disabled=true
   status('')
   try{await handler()}catch(e){status(e.message)}finally{pending--;$(id).disabled=false}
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
 return {busy:()=>saving||pending>0}
}
