import {setupBrands} from './brands.mjs'
import {bundle,loadKit,starter,useWorkspaceBrands} from './brand-kit.mjs'
import {readEditable,toScenario} from './model.mjs'
import {download} from './download.mjs'

// The same library serves Settings and the editor. Only an editor can apply
// a kit. Install the controls once, even after reopening or changing scenarios.
const library={}
let show,context
const sample={name:'Sample walkthrough',scenes:[{name:'Getting started',line:'Open your first project.'}]}
export async function brandPreview(box,brand,api){
 try{
  useWorkspaceBrands(id=>api('brands/open',{id}))
  const kit=brand?await loadKit(brand):starter
  if(!box.isConnected)return
  const logo=document.createElement('img')
  logo.alt=kit.name
  logo.src=brand?kit.logo:'/logo.png'
  const palette=document.createElement('div')
  palette.className='row'
  for(const key of ['ink','accent','background','highlight']){
   const swatch=document.createElement('span')
   swatch.style.backgroundColor=kit[key]
   swatch.title=key+' '+kit[key]
   palette.append(swatch)
  }
  palette.append(kit.font)
  box.replaceChildren(logo,palette)
 }catch{box.textContent='Brand preview unavailable.'}
}
export async function openBrands({api,present,draft,apply}){
 const panel=document.getElementById('brands')
 if(panel.open)return
 const result=await api('brands/library')
 context={api,draft,apply}
 Object.assign(library,result)
 useWorkspaceBrands(id=>api('brands/open',{id}))
 show??=setupBrands({present,library,active:()=>context.draft||sample,download,
  async publish(selected,kit){
   const previous=library.brands.some(b=>b.id===selected)?selected:null
   Object.assign(library,await context.api(kit?'brands/save':'brands/remove',{version:library.version,previous,kit}))
  },
  apply:(ref,defaults)=>context.apply(ref,defaults)
 })
 panel.querySelector('#brand-heading').textContent=draft?'Choose a brand':'Workspace brands'
 const action=panel.querySelector('#apply-brand')
 action.hidden=!apply
 action.firstChild.textContent='Apply to scenario '
 panel.querySelector('#save-brand').classList.toggle('primary',!apply)
 panel.querySelector('#save-brand').classList.toggle('secondary',!!apply)
 show()
}

export async function exportScenario(kind,draft,api){
 const {brand,...fields}=draft
 const project=readEditable(fields)
 const encode=v=>JSON.stringify(v,null,2)+'\n'
 useWorkspaceBrands(id=>api('brands/open',{id}))
 if(kind==='project'||kind==='backup'){
  const data=brand?{format:'itsademo.project.v2',project,brand:await loadKit(brand)}:project
  return download(kind==='backup'?'draft.itsademo.json':'demo.itsademo.json',encode(data))
 }
 if(project.scenes.some(scene=>scene.steps.some(s=>s.action==='signIn')))
  throw Error('Save a project file and use the browser extension for private sign-in.')
 if(brand){
  if(kind==='clipboard')throw Error('Download the CLI bundle to include brand artwork.')
  return download('demo.zip',await bundle(draft))
 }
 const script=encode(toScenario(project))
 if(kind==='clipboard')return navigator.clipboard.writeText(script)
 download('demo.json',script)
}
