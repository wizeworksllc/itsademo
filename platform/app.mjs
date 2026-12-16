import '/ui.mjs'

const $=id=>document.getElementById(id)
const form=document.querySelector('form'),dialog=document.querySelector('dialog'),player=document.querySelector('video')
const status={queued:'Queued',preparing:'Starting',recording:'Recording',rendering:'Rendering',uploading:'Checking video',
  completed:'Ready',failed:'Failed',interrupted:'Interrupted',cancelling:'Stopping',cancelled:'Cancelled'}
const finished=['completed','failed','interrupted','cancelled']
let session,workspace,busy=false,refreshId=0,previous
async function post(path,body={},file=false) {
  const res=await fetch('/v1/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Itsademo':'preview',
    ...(session?{Authorization:'Bearer '+session}:{})},body:JSON.stringify(body)})
  if (res.status===401) session=null
  if (!res.ok) throw Error((await res.json()).error || 'Request failed.')
  return file?res.blob():res.json()
}
function error(text='') {
  $('error').textContent=text
  $('error').hidden=!text
}
function el(tag,text) {
  const node=document.createElement(tag)
  node.textContent=text
  return node
}
function enable() {
  const target=form.elements.target.value
  const available=workspace?.runners.some(r=>r.target===target && r.online)
  $('record').disabled=busy || !available || workspace.jobs.some(j=>j.target===target && !finished.includes(j.state))
}
function row(job) {
  const article=el('article',''),title=el('div','')
  article.dataset.state=job.state
  const time=new Date(job.created).toLocaleTimeString([],{hour:'numeric',minute:'2-digit',second:'2-digit'})
  title.append(el('b',job.target==='device'?'Studio PC':'Cloud runner'),el('small',time+(job.seconds?' · '+job.seconds.toFixed(1)+'s':'')))
  const state=el('span',job.state==='recording' && job.scene!==null?'Scene '+(job.scene+1)+' of '+workspace.scenes.length:status[job.state])
  state.className=job.state
  article.append(title,state)
  const path='jobs/'+job.id+'/'
  const ready=job.state==='completed'
  if (ready || !finished.includes(job.state)) {
    const action=el('button',ready?'Review':'Cancel')
    action.className='btn secondary'
    action.disabled=job.state==='cancelling'
    action.onclick=async()=>{
      action.disabled=true
      try {
        if (!ready) {
          await post(path+'cancel')
          return await refresh()
        }
        const blob=await post(path+'movie',{},true)
        const stem='forma-'+job.id.slice(0,8)
        $('heading').textContent=title.querySelector('b').textContent+' · '+time
        $('download').download=stem+'.mp4'
        $('download').href=player.src=URL.createObjectURL(blob)
        $('report').onclick=async()=>{
          try {
            const link=el('a','')
            link.href=URL.createObjectURL(await post(path+'report',{},true))
            link.download=stem+'.run.json'
            link.click()
            setTimeout(()=>URL.revokeObjectURL(link.href),30000)
          } catch { dialog.close();error('Could not load this report. Try again.') }
        }
        dialog.showModal()
      } catch (e) {error(e.message)}
      finally {action.disabled=job.state==='cancelling'}
    }
    article.append(action)
  }
  return article
}
dialog.onclose=()=>{
  player.pause()
  URL.revokeObjectURL(player.src)
  player.removeAttribute('src')
  player.load()
  $('download').removeAttribute('href')
}
async function refresh() {
  const id=++refreshId
  try {
    if (!session) session=(await post('dev-session')).token
    const next=await post('workspace')
    if (id!==refreshId) return
    if (!workspace || workspace.revision!==next.revision)
      $('scenes').replaceChildren(...next.scenes.map(s=>el('li',s)))
    workspace=next
    for (const runner of next.runners) {
      $(runner.target).textContent=runner.online?'Online':'Offline'
      $(runner.target).classList.toggle('online',runner.online)
    }
    const key=next.jobs.map(j=>[j.id,j.state,j.scene].join('/')).join(',')
    if (key!==previous) {
      $('empty').hidden=!!next.jobs.length
      $('list').replaceChildren(...next.jobs.map(row))
      previous=key
    }
    if ($('error').textContent.startsWith('Reconnecting')) error()
    enable()
  } catch {
    if (id!==refreshId) return
    workspace=null
    $('record').disabled=true
    error('Reconnecting to the preview. Existing recordings will stay in the queue.')
  }
}
form.onchange=enable
form.onsubmit=async event=>{
  event.preventDefault()
  if (busy || !workspace || $('record').disabled) return
  busy=true
  enable()
  error()
  const target=form.elements.target.value
  const body={revision:workspace.revision,request:crypto.randomUUID(),target}
  if (target==='device') body.device=workspace.runners.find(r=>r.target===target).id
  try {
    await post('jobs',body)
    await refresh()
    $('takes').scrollIntoView({block:'nearest'})
  } catch {error('Recording request unconfirmed. Check recent recordings before trying again.')}
  finally {busy=false;enable()}
}
await refresh()
setInterval(refresh,1100)
