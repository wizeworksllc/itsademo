import {takeStamp,esc,ic,notify,videoKind as name,videoAccess as visibility,editLabel,videoDuration} from './desk-ui.mjs'
import {checkReport} from './evidence.mjs'
import {markers,downloadReport} from './review-markers.mjs'

const clock=n=>Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0')


// Only refresh the list. Never replace a playing movie or paint over a draft.
export function scenarioVideos({api,root,signal,media,edit,review,resume,remember}){
 let total,latest,selected,host,more,rows=[],loading=false,version=0,playing,failed=false,pending=0
 // A page of recent exports can push the source for Play scene off page one.
 const find=id=>rows.find(j=>j.id===id)||(latest?.id===id?latest:undefined)
 const reports=new Map()
 function report(id){
  if(!reports.has(id))reports.set(id,api('jobs/'+id+'/report').then(data=>{
   const result=checkReport(data)
   if(result.output.sha256!==find(id)?.checksum)throw Error('The recording and report do not match.')
   return result
  }).catch(e=>{reports.delete(id);throw e}))
  return reports.get(id)
 }
 const scenes=r=>markers(r).filter(p=>!p.step)
 async function shortcut(){
  const el=root.querySelector('[data-scene-video]')
  if(!el)return
  el.hidden=true
  if(!latest)return
  const id=latest.id
  try{
   const r=await report(id)
   if(id!==latest?.id||!el.isConnected)return
   const points=scenes(r),index=Number(el.dataset.sceneVideo),point=points[index]
   if(!point||!point.name||point.name!==el.dataset.name||points.length!==Number(el.dataset.count))return
   el.dataset.source=id
   el.dataset.at=point.at
   el.innerHTML=ic('play')
   el.append('Play scene at '+clock(point.at)+' in latest recording')
   el.hidden=false
  }catch{/* Older recordings can lack a timing report. */}
 }
 function list(){
  if(!host?.isConnected)return
  const box=host.querySelector('.takes'),y=box.scrollTop
  const visible=latest&&selected===latest.id&&!rows.some(j=>j.id===selected)?[latest,...rows]:rows
  const focused=box.querySelector('.take:focus')?.dataset.select
  box.innerHTML=`<div class="cap"><h3>All videos (${total??0})</h3><small>${pending?pending+' in progress':'Newest first'}</small></div>`+
   visible.map(j=>`<button class="take" aria-pressed="${j.id===selected}" data-select="${j.id}">
    <span class="still"><video muted preload="metadata" playsinline src="${media(j,'movie')}#t=0.1"></video><time>${videoDuration(j.seconds)}</time></span>
    <span><strong>${name(j)} ${j===rows[0]?'<em>Latest</em>':j===latest?'<em>Latest recording</em>':''}</strong><small>${takeStamp(j)}</small>
    <small>${ic(j.shared?'link':'lock')} ${visibility(j)}</small></span></button>`).join('')+
   (more?'<button class="more">Load older videos</button>':'')
  box.scrollTop=y
  if(focused)box.querySelector(`[data-select="${focused}"]`)?.focus({preventScroll:true})
 }
 async function show(id,at){
  if(!host?.isConnected)return
  const j=find(id),target=host.querySelector('.watch'),ticket=++version
  playing?.pause()
  selected=j?.id
  if(j)remember({id:j.id,cursor:j.cursor})
  list()
  if(!j){
   target.innerHTML=`<p class="empty">${failed?'Could not load videos.':total===undefined?'Checking recordings…':'Completed videos saved to Workspace will appear here. Choose Record video to make a take.'}</p>`
   return
  }
  target.innerHTML=`<div class="cap"><div><h3>${name(j)}</h3><small>${takeStamp(j)} · <span data-access>${visibility(j)}</span></small></div>
    <div class="row"><button data-review>Review &amp; share</button><a download class="button" href="${media(j,'download')}">${ic('download')} Download MP4</a>
    ${edit&&editLabel(j)?'<button data-cut class="primary">'+ic('film')+' '+editLabel(j)+'</button>':''}</div></div>
    <video class="viewer" controls playsinline preload="metadata" src="${media(j,'movie')}"></video>
    <div class="jumps"></div>`
  const v=playing=target.querySelector('video')
  target.querySelector('[data-review]').onclick=()=>{
   v.pause()
   review(j,shared=>{
    // Refresh normally fetches only the first page. Keep older rows in sync
    // with the review dialog without replacing the paused player.
    const row=find(id)
    if(!row||signal.aborted)return
    row.shared=shared
    if(latest?.id===id)latest.shared=shared
    if(selected===id&&host?.isConnected)host.querySelector('[data-access]').textContent=visibility(row)
    list()
   })
  }
  const cut=target.querySelector('[data-cut]')
  if(cut)cut.onclick=()=>{v.pause();edit(j)}
  if(at!==undefined){v.currentTime=at;v.play().catch(()=>{})}
  const jumps=target.querySelector('.jumps')
  try{
   const r=await report(id)
   if(version!==ticket||!jumps.isConnected)return
   const points=scenes(r)
   jumps.innerHTML=`<div class="between"><strong>${points.length?j.assembled?'Chapters':'Jump to scene':'Video details'}</strong>
    <button class="plain">${ic('download')} Report</button></div><div class="jumpList"></div>`
   jumps.querySelector('button').onclick=()=>downloadReport(r,id)
   if(points.length){
    const select=document.createElement('select')
    select.setAttribute('aria-label','Go to scene')
    select.append(new Option('Go to scene…',''),...points.map(p=>new Option(clock(p.at)+' · '+p.name,String(p.at))))
    select.onchange=()=>{
     if(select.value==='')return
     v.currentTime=Number(select.value)
     select.value=''
     v.play().catch(()=>{})
    }
    target.querySelector('.cap .row').append(select)
   }
   const buttons=points.map(({at,name})=>{
    const b=document.createElement('button')
    b.innerHTML=`<small>${clock(at)}</small>${esc(name)}`
    b.onclick=()=>{v.currentTime=at;v.play().catch(()=>{})}
    return b
   })
   jumps.lastElementChild.append(...buttons)
   v.ontimeupdate=()=>{
    const active=points.findLastIndex(p=>p.at<=v.currentTime+.01)
    buttons.forEach((b,i)=>b.classList.toggle('current',i===active))
   }
   v.ontimeupdate()
  }catch(e){jumps.textContent=e.message}
 }
 let refreshRequested=false
 async function refresh(older=false){
  if(loading||signal.aborted||document.hidden)return
  loading=true
  try{
   const result=await api('catalog/videos',older?{before:rows.at(-1).cursor}:{})
   if(signal.aborted)return
   // Rebuild the loaded portion on reload. Stop at the saved ordinal even
   // when the chosen take was removed in another tab.
   const restored=[]
   if(resume&&!older&&resume.id!==result.latest?.id){
    let page=result
    while(resume&&page.more&&BigInt(page.items.at(-1).cursor)>BigInt(resume.cursor||0)){
     const before=page.items.at(-1).cursor
     page=await api('catalog/videos',{before})
     if(signal.aborted)return
     if(!page.items.length||BigInt(page.items.at(-1).cursor)>=BigInt(before))break
     restored.push(...page.items)
    }
   }
   const previous=find(selected),changed=failed||pending!==result.pending||total!==result.total||JSON.stringify(latest)!==JSON.stringify(result.latest)||JSON.stringify(rows.slice(0,12))!==JSON.stringify(result.items)
   pending=result.pending
   failed=false
   const priorLength=rows.length
   if(older)rows.push(...result.items.filter(j=>!rows.some(row=>row.id===j.id)))
   else if(changed){
    const last=result.items.at(-1)?.id
    const offset=rows.findIndex(j=>j.id===last)
    const extended=offset<0?[]:rows.slice(offset+1)
    rows=result.items.concat(restored.length?restored:extended.length+result.items.length<=result.total?extended:[])
   }
   total=result.total
   more=rows.length<total&&rows.length>0&&(!older||result.more)
   latest=result.latest
   const badge=root.querySelector('[data-ed="mode:Videos"] em')
   if(badge)badge.textContent=total
   if(!older&&!changed)return
   shortcut()
   if(!host?.isConnected)return
   if(resume){
    const saved=find(resume.id)
    resume=null
    show(saved?.id)
    if(saved)host.querySelector('.take[aria-pressed=true]')?.scrollIntoView({block:'nearest'})
    else{
     remember(null)
     host.querySelector('.watch').textContent='That video is no longer available. Choose another video.'
    }
    return
   }
   const focusNext=older&&host.querySelector('.more:focus')
   if(!find(selected)||find(selected).shared!==previous?.shared)show(find(selected)?.id||rows[0]?.id)
   else list()
   if(focusNext&&rows[priorLength])host.querySelector(`[data-select="${rows[priorLength].id}"]`)?.focus()
  }catch(e){
   failed=true
   if(!signal.aborted&&host?.isConnected){if(!rows.length)show();notify(e.message)}
  }finally{
   loading=false
   if(refreshRequested){refreshRequested=false;void refresh()}
  }
 }
 const timer=setInterval(()=>{if(!document.querySelector('dialog[open]'))refresh()},8000)
 root.ownerDocument.querySelector('#assembly')?.addEventListener('close',()=>refresh(),{signal})
 signal.addEventListener('abort',()=>{clearInterval(timer);playing?.pause()})
 document.addEventListener('visibilitychange',()=>refresh(),{signal})
 return {
  recordingReady(){
   if(loading)refreshRequested=true
   else void refresh()
  },
  get count(){return total??'…'},
  mount(node,start){
   if(host!==node)playing?.pause()
   host=node
   if(!node){resume=null;remember(null);shortcut();if(total===undefined)refresh();return}
   node.innerHTML='<section class="panel takes"></section><section class="panel watch"></section>'
   node.querySelector('.takes').onclick=e=>{
    const b=e.target.closest('[data-select]')
    if(b){
     show(b.dataset.select)
     if(matchMedia('(max-width:760px)').matches)host.querySelector('.watch').scrollIntoView({block:'start'})
    }
    if(e.target.closest('.more'))refresh(true)
   }
   show(start?.id||selected||rows[0]?.id,start?.at)
   refresh()
  }
 }
}
