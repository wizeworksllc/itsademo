import { projectPlan,prefixSize,indexSize,decodeIndex } from './backup-plan.mjs'
import { loadKit,storeKit } from './brand-kit.mjs'

const dialog=document.getElementById('backup')
const $=id=>document.getElementById('backup-'+id)
const count=(n,unit)=>n+' '+unit+(n===1?'':'s')
const key=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('')
async function send(action,body,signal,digest,id=key()) {
  const headers={'Content-Type':digest?'application/octet-stream':'application/json','X-Itsademo':'studio'}
  if (digest) headers['X-Itsademo-Index']=digest
  const response=await fetch('/studio-api/'+id+'/'+action,{method:'POST',headers,signal,
    body:digest?body:JSON.stringify(body),cache:'no-store'})
  if (!response.ok) throw Error((await response.json()).error || 'Unable to transfer the project.')
  return action==='backup'?response.blob():response.json()
}

export function setupBackup({download,insert,open}) {
  let task
  function status(message='',error=false) {
    $('message').textContent=message
    $('message').hidden=!message
    $('message').classList.toggle('failed',error)
  }
  function close() {
    task?.abort()
    task=null
    $('apply').onclick=null
    dialog.close()
  }
  $('cancel').onclick=close
  dialog.oncancel=e=>{e.preventDefault();close()}
  document.getElementById('projects').addEventListener('close',()=>{if (dialog.open) close()})
  $('restore').onclick=()=>$('file').click()
  $('file').onchange=()=>{
    const [file]=$('file').files
    $('file').value=''
    if (file) start({file})
  }
  function describe(plan,file) {
    $('summary').hidden=false
    $('name').textContent=plan.project.name || 'Untitled demo'
    const {entry,media}=plan
    const videos=[...media.values()].filter(a=>a.run?.status==='complete').length
    const audio=[...media.values()].filter(a=>a.track).length
    $('counts').textContent=[count(entry.versions.length,'version'),count(videos,'video'),
      count(entry.savedCuts?.length || 0,'saved cut'),count(audio,'audio file'),
      file && (file.size/1048576).toFixed(1)+' MiB'].filter(Boolean).join(' · ')
    $('help').textContent=file?
      'Restore as a separate project with its own media. Existing projects stay unchanged. Only restore backups you trust.':
      'This unencrypted .itsademo file includes the draft, history, brand artwork and local media, including any unmasked originals. Store it privately. To open it later, choose Projects → Restore backup.'
  }
  async function restore(file,{plan,data,digest},signal) {
    status('Checking and copying media on this computer…')
    const {ids,receipt}=await send('restore',file,signal,digest)
    let index
    try {
      for (const kit of data.kits) {
        signal.throwIfAborted()
        const ref=await storeKit(kit)
        if (!plan.brands.has(ref.id)) throw Error('Brand artwork changed during restore.')
      }
      signal.throwIfAborted()
      plan.remap(ids)
      index=insert(plan.project,{...plan.entry,restored:true,updated:Date.now()})
    } finally {
      send(index===undefined?'restore-discard':'restore-commit',{},null,null,receipt).catch(()=>{})
    }
    close()
    open(index)
  }
  async function start({file,project,entry}) {
    const job=task=new AbortController(),{signal}=job
    $('title').textContent=file?'Restore backup':'Back up project'
    $('apply').textContent=file?'Restore copy':'Download backup'
    $('apply').hidden=$('summary').hidden=$('notice').hidden=true
    $('cancel').textContent='Cancel'
    $('help').textContent=''
    status('Checking the project…')
    dialog.showModal()
    function fail(e) {
      if (task!==job) return
      $('apply').hidden=true
      $('cancel').textContent='Close'
      status(e instanceof SyntaxError || e instanceof TypeError?'Could not read the project. Check the file and local server.':e.message,true)
    }
    try {
      let read
      if (file) {
        if (file.size<prefixSize) throw Error('Choose a complete ItsaDemo! backup.')
        const prefix=new Uint8Array(await file.slice(0,prefixSize).arrayBuffer())
        const bytes=new Uint8Array(await file.slice(prefixSize,prefixSize+indexSize(prefix)).arrayBuffer())
        read=await decodeIndex(prefix,bytes,file.size)
      }
      if (task!==job) return
      const plan=file?read.plan:projectPlan({project,entry})
      describe(plan,file)
      status()
      $('apply').hidden=$('apply').disabled=$('notice').hidden=false
      $('apply').onclick=async()=>{
        $('apply').disabled=true
        try {
          if (file) return await restore(file,read,signal)
          status('Checking media and preparing your download…')
          const kits=[]
          for (const id of plan.brands) {
            signal.throwIfAborted()
            kits.push(await loadKit({id}))
          }
          const blob=await send('backup',{project:plan.project,entry:plan.entry,kits},signal)
          signal.throwIfAborted()
          const name=plan.project.name.replace(/[^\p{L}\p{N}]+/gu,'-').slice(0,55)
          download('ItsaDemo-'+(name || 'project')+'.itsademo',blob)
          $('apply').hidden=true
          $('cancel').textContent='Done'
          status('Download started. Check your downloads for the .itsademo file.')
        } catch (e) {fail(e)}
      }
    } catch (e) {fail(e)}
  }
  return {create:(project,entry)=>start({project,entry})}
}
