import {setupBrands} from './brands.mjs'
import {bundle,loadKit,starter,useWorkspaceBrands} from './brand-kit.mjs'
import {readEditable,toScenario} from './model.mjs'
import {download} from './download.mjs'

// Settings, the scenario editor and new demos share one brand library.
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
export async function openBrands({api,present,draft,apply,create=false,initial}){
 const panel=document.getElementById('brands')
 if(panel.open)return
 const result=initial??await api('brands/library')
 context={api,draft,apply,present}
 Object.assign(library,result)
 useWorkspaceBrands(id=>api('brands/open',{id}))
 show??=setupBrands({present:panel=>context.present(panel),library,active:()=>context.draft||sample,download,
  async publish(selected,kit){
   const previous=library.brands.some(b=>b.id===selected)?selected:null
   Object.assign(library,await context.api(kit?'brands/save':'brands/remove',{version:library.version,previous,kit}))
  },
  apply:(ref,defaults)=>context.apply(ref,defaults)
 })
 panel.querySelector('#brand-heading').textContent=create?'Create a brand':draft?'Choose a brand':'Workspace brands'
 const action=panel.querySelector('#apply-brand')
 action.hidden=!apply
 action.firstChild.textContent=create?'Save and use brand ':'Apply to scenario '
 panel.querySelector('#save-brand').hidden=create
 panel.querySelector('#save-brand').classList.toggle('primary',!apply)
 panel.querySelector('#save-brand').classList.toggle('secondary',!!apply)
 show({create})
}

// Keep the original dialog mounted under Brands, including any selected file.
export function demoBrand(form,after,api,{onChange=()=>{},importing=false}={}){
 const field=document.createElement('div')
 field.className='demoBrand'
 field.innerHTML=`<label for="demo-brand">Brand (optional)</label>
  <button type="button" disabled>Create a brand</button>
  <select name="brandId" id="demo-brand" aria-describedby="demo-brand-hint"></select>
  <small id="demo-brand-hint" aria-live="polite">Loading workspace brands…</small>`
 after.after(field)
 const select=field.querySelector('select'),button=field.querySelector('button'),hint=field.querySelector('small')
 const fallback=new Option(importing?'Use file settings':'ItsaDemo! (default)','')
 select.add(fallback)
 let list,locked=false
 function describe(){
  hint.textContent=select.value?'Uses this brand’s logo, colors and recording settings.':
   importing?'Keep the file’s brand if included, or choose a workspace brand.':
   list.brands.length?'You can change the brand later in Style.':'Create a brand to use your own logo and colors.'
 }
 function refresh(next,id=select.value){
  list={...next}
  select.replaceChildren(fallback,...list.brands.map(brand=>new Option(brand.name,brand.id)))
  select.value=id
  if(select.selectedIndex<0)select.value=''
  button.textContent='Create a brand'
  button.disabled=locked
  describe()
 }
 async function load(){
  button.disabled=true
  try{refresh(await api('brands/library'))}
  catch{
   hint.textContent='Couldn’t load workspace brands. You can still continue.'
   button.textContent='Retry'
   button.disabled=locked
  }
 }
 select.onchange=()=>{describe();onChange()}
 button.onclick=async()=>{
  if(!list)return load()
  const before=select.value
  let chosen=before
  await openBrands({api,initial:list,create:true,
   draft:{...sample,name:form.elements.title?.value.trim()||sample.name},
   present(panel){
    panel.classList.remove('workspace-view')
    panel.showModal()
    panel.addEventListener('close',()=>{
     refresh(library,chosen)
     if(select.value!==before)onChange()
     select.focus()
    },{once:true})
   },
   apply(ref){chosen=ref.id}
  })
 }
 load()
 return {lock(value){locked=value;select.disabled=button.disabled=value}}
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
