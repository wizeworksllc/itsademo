// Offline design review adapter. No API, third-party resources or credentials.
const preview=true
let space='wize',current='p0'
const librarySites=[
 ['RocketEase','Production','app.rocketease.com'],['RocketEase','Staging','staging.rocketease.com'],
 ['RocketEase','Local development','localhost:3000'],['ItsaDemo!','Staging','staging.itsademo.app'],['Piggles','Production','mypiggles.com'],
 ['WizeLens','Staging','staging.wizelens.com'],['Jotacular','Production','jotacular.com'],['ItsaDemo!','Production','itsademo.app']
].map(([name,environment,host])=>({name,environment,origin:(host.includes('localhost')?'http://':'https://')+host}))
const examples=[
 ['LinkedIn app review','Review the LinkedIn integration flow',0,12],
 ['Google OAuth verification','Verify the OAuth consent flow',3,8],
 ['Instagram publishing','Create and publish a post',4,11],
 ['Product walkthrough','End-to-end tour for new users',5,14],
 ['Facebook permissions','Review Facebook Page access',0,9],
 ['Onboarding tutorial','Activate a new account',4,6],
 ['Create and edit document','Create and update a document',6,7],
 ['Account setup flow','Sign up and configure settings',7,9]
]
const docs=new Map()
const makeDoc=(id,draft,desc='')=>docs.set(id,{draft,desc,version:1,versions:[]})
for(const [j,[name,desc,k,count]] of examples.entries()){
 const draft={...blank(),name,url:librarySites[k].origin+'/settings/integrations',captions:true}
 const provider=['LinkedIn','LinkedIn','Instagram','LinkedIn','Facebook'][j]||'LinkedIn'
 const sequence=[step('assert','Integrations','heading'),step('pause'),step('click','Settings'),step('click','Integrations'),step('click','Connect '+provider),step('pause'),step('highlight','Connect '+provider),step('assert','Integrations','heading'),step('click','Posts'),step('pause'),step('click','Analytics'),step('click','Settings'),step('highlight','Integrations'),step('wide')]
 const names=['Open RocketEase','Check sign-in','Open settings','Open integrations','Choose a provider','Wait for response','Review access','Verify connection','Open posts','Wait for the page','Review analytics','Return to settings','Highlight integrations','Reset zoom']
 draft.scenes=sequence.slice(0,count).map((s,n)=>({name:names[n],line:n===4?'Click Connect to link your '+provider+' account to RocketEase.':'',steps:[s]}))
 makeDoc('p'+j,draft,desc)
}
const demoJobs=[
 ['p3','rendering',68],['p2','recording',24],['p1','preparing',12],
 ['p0','completed',0,204],['p1','completed',0,138],['p2','completed',0,116],['p4','failed'],['p6','completed',0,54]
].map(([project,state,progress,seconds],j)=>({id:'j'+j,project,state,progress,seconds,time:Date.now()-(j+1)*2100000}))
const doc=docs.get('p0')
doc.versions.push({version:1,draft:{...doc.draft,name:'LinkedIn review draft'},date:Date.now()-86400000})
doc.version=2
async function api(path,body={},id=current) {
 const p=docs.get(id)
 if(path==='workspace')return {spaces:[{name:'WizeWorks',id:space}],active:{name:'WizeWorks',id:space},account:{name:'Jamie Dalton',email:'jamie@example.com'},
  runners:[{name:'Cloud worker',online:true}],selected:{custom:true,name:p.draft.name,version:p.version,id},plan:{site:p.draft.url,inputs:flatten(p.draft).filter(x=>x.item.action==='click').length},revision:'sample'}
 if(path==='catalog/list')return {sites:librarySites,items:[...docs].map(([id,x])=>({id,desc:x.desc,name:x.draft.name,
  version:x.version,steps:flatten(x.draft).length,origin:URL.parse(x.draft.url)?.origin||''})),runs:structuredClone(demoJobs)}
 if(path==='catalog/versions')return p.versions
 if(path==='catalog/version')return p.versions.find(x=>x.version===body.version)
 if(path==='catalog/site'){
  const origin=new URL(body.url).origin
  const x=librarySites.find(s=>s.origin===origin)
  if(x)Object.assign(x,body)
  else librarySites.push({...body,origin})
  return {origin}
 }
 if(path==='projects/open')return structuredClone(p)
 if(path==='projects/create'){
  const project=crypto.randomUUID()
  makeDoc(project,body.draft)
  return {project}
 }
 if(path==='projects/update'){
  p.versions.unshift({version:p.version,date:Date.now(),draft:p.draft})
  p.draft=body.draft
  return {version:++p.version}
 }
 if(path==='jobs'){
  const j={project:id,id:crypto.randomUUID(),time:Date.now(),state:'recording',progress:15}
  demoJobs.unshift(j)
  setTimeout(()=>{if(j.state==='recording')Object.assign(j,{state:'completed',seconds:12})},5000)
  return j
 }
 if(path.endsWith('/cancel'))demoJobs.find(x=>x.id===path.split('/')[1]).state='cancelled'
}
