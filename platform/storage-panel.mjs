import {videoDuration} from './desk-ui.mjs'
const $=id=>document.getElementById(id)
const date=value=>new Date(value).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'medium'})
const details=item=>date(item.finished)+' · '+videoDuration(item.seconds)+' · '+size(item.bytes)
const size=n=>n<1024?n+' B':n<1024**2?Math.ceil(n/1024)+' KB':
  n<1024**3?(n/1024**2).toFixed(1)+' MB':(n/1024**3).toFixed(2)+' GB'
const label=item=>(item.assembled?'Export':'Recording')+' · '+item.name
function element(tag,text) {
  const node=document.createElement(tag)
  node.textContent=text
  return node
}

export function storagePanel(workspace,post,refresh,current,present,returnToScenario) {
  const panel=$('storage-panel'),confirm=$('storage-confirm'),items=$('storage-items')
  const notice=$('storage-notice'),yes=$('storage-yes'),cancel=$('storage-cancel')
  const pages=[null]
  const back=$('storage-return'),search=$('storage-search')
  back.hidden=!returnToScenario
  back.onclick=async()=>{
    if(!valid()||loading||saving||!returnToScenario)return
    panel.close()
    await returnToScenario()
  }
  search.value=''
  function filter(){
    const term=search.value.trim().toLocaleLowerCase()
    const rows=items.querySelectorAll('.storage-file')
    let matches=0
    for(const row of rows){
      row.hidden=!row.firstChild.textContent.toLocaleLowerCase().includes(term)
      if(row.hidden)row.querySelector('video')?.pause()
      else matches++
    }
    $('storage-count').textContent=matches+' of '+rows.length+' on this page'
    search.parentElement.hidden=!rows.length
  }
  search.oninput=filter
  let trash=false,data,loading=false,saving=false
  const valid=()=>panel.open && current()===workspace.id
  const call=(action,body)=>post('storage/'+action,body)
  const close=()=>{if (!loading && !saving) panel.close()}
  panel.querySelector('.close').onclick=close
  panel.oncancel=event=>{if (loading || saving) event.preventDefault()}
  panel.onclose=()=>{items.replaceChildren();confirm.close()}
  confirm.oncancel=event=>{if (saving) event.preventDefault()}
  cancel.onclick=()=>confirm.close()
  function ask(item,action) {
    if (!valid() || loading || saving) return
    items.querySelector('video')?.pause()
    const deleting=action==='delete',restore=action==='restore'
    const title=deleting?'Delete forever':restore?'Restore video':'Move to trash'
    $('storage-question').textContent=title+'?'
    $('storage-which').textContent=label(item)+' · '+details(item)
    $('storage-effect').textContent=deleting?
      'The video and report will be permanently removed from this workspace. You can’t undo this. Downloaded copies stay on your devices.':
      restore?'The original project will get the video and report back. The video will be private.':
      (item.shared?'The public link will stop working, even after a restore. ':'')+
      'The video and report will be unavailable to everyone in this workspace. You can restore them for '+data.days+' days. After that they’ll be deleted automatically.'
    const error=$('storage-error')
    error.hidden=true
    yes.textContent=title
    yes.disabled=cancel.disabled=false
    yes.onclick=async()=>{
      if (!valid() || saving) return
      yes.disabled=cancel.disabled=saving=true
      try {
        await call(action,{id:item.id,project:item.project,version:item.version,days:data.days})
        if (!valid()) return
        confirm.close()
        pages.length=1
        await refresh()
        if (valid()) await load(deleting?'Video permanently deleted.':restore?'Video restored.':'Video moved to Trash.')
      } catch (e) {
        error.textContent=e.message
        error.hidden=false
      } finally {saving=cancel.disabled=false}
    }
    confirm.showModal()
  }
  function file(item) {
    const entry=element('div',''),title=element('div',''),actions=element('div','')
    entry.className='storage-file'
    entry.dataset.id=item.id
    actions.className='private-tools'
    title.append(element('b',label(item)),element('small',details(item)+' · '+(item.shared?'Public · Link only':'Private')))
    entry.append(title,actions)
    function button(text,action) {
      const button=element('button',text)
      button.className='btn secondary'
      button.dataset.action=action
      button.onclick=()=>ask(item,action)
      actions.append(button)
      return button
    }
    if (trash) {
      const expired=item.deadline<=Date.now()
      title.append(element('small',expired?'Deletion pending':'Restore before '+date(item.deadline)))
      button('Restore','restore').disabled=expired
      const danger=element('details','')
      danger.append(element('summary','More actions'),button('Delete forever','delete'))
      actions.append(danger)
    } else {
      const preview=button('Preview','preview')
      preview.onclick=()=>{
        const previous=items.querySelector('video')
        if (previous) {
          const same=entry.contains(previous)
          previous.parentElement.querySelector('[data-action=preview]').textContent='Preview'
          previous.remove()
          if (same) return
        }
        const video=document.createElement('video')
        video.controls=video.playsInline=true
        video.src='/v1/media/'+workspace.id+'/'+item.project+'/'+item.id+'/movie'
        video.onerror=()=>{if (video.isConnected) notice.textContent='Could not load this video. Reopen storage and try again.'}
        preview.textContent='Hide'
        entry.append(video)
        video.play().catch(()=>{})
      }
      button('Move to trash','trash')
    }
    return entry
  }
  function draw() {
    $('storage-total').textContent=size(data.bytes)+(data.limit?' of '+size(data.limit):'')+' used'
    const usage=$('storage-usage')
    usage.hidden=!data.limit
    if(data.limit){usage.max=data.limit;usage.value=data.bytes}
    $('storage-breakdown').textContent=size(data.bytes-data.trashBytes-data.pending)+' in videos and reports · '+
      size(data.trashBytes)+' in Trash'+(data.pending?' · '+size(data.pending)+' uploading or awaiting cleanup':'')
    $('storage-period').textContent='Keep new items in Trash for '+data.days+' days'
    $('trash-days').value=String(data.days)
    $('save-days').disabled=true
    $('stored-videos').textContent='Videos ('+data.active+')'
    $('trashed-videos').textContent='Trash ('+data.trash+')'
    $('stored-videos').setAttribute('aria-pressed',String(!trash))
    $('trashed-videos').setAttribute('aria-pressed',String(trash))
    $('storage-explain').textContent=trash?'Items count toward storage until deleted. Dates are shown in your local time.':
      'Recordings and exports from every project. Source videos used in saved assemblies or exports are protected.'
    items.replaceChildren(...data.items.map(file))
    search.value=''
    filter()
    if (!data.items.length) items.append(element('p',trash?'Trash is empty.':'No saved videos here.'))
    $('storage-next').hidden=!data.next
    $('storage-back').hidden=pages.length===1
    $('storage-content').hidden=false
  }
  async function load(message='') {
    loading=true
    notice.classList.remove('success')
    notice.textContent='Loading storage…'
    try {
      data=await call('list',{trash,before:pages.at(-1)})
      if (!valid()) return
      draw()
      notice.classList.add('success')
      notice.textContent=message
    } catch (e) {
      $('storage-content').hidden=true
      notice.textContent=e.message
    } finally {loading=false}
  }
  function select(next) {
    if (loading || saving) return
    trash=next
    pages.length=1
    load()
  }
  $('stored-videos').onclick=()=>select(false)
  $('trashed-videos').onclick=()=>select(true)
  $('storage-next').onclick=()=>{if (!loading && !saving && data.next) {pages.push(data.next);load()}}
  $('storage-back').onclick=()=>{if (!loading && !saving && pages.length>1) {pages.pop();load()}}
  $('trash-days').onchange=()=>{$('save-days').disabled=Number($('trash-days').value)===data.days}
  $('save-days').onclick=async()=>{
    if (!valid() || saving || loading) return
    saving=true
    try {
      await call('policy',{days:Number($('trash-days').value),previous:data.days})
      $('storage-policy').open=false
      await load('New recovery period saved. Existing deadlines are unchanged.')
    } catch (e) {notice.classList.remove('success');notice.textContent=e.message}
    finally {saving=false}
  }
  $('storage-workspace').textContent=workspace.name
  $('storage-content').hidden=true
  $('storage-policy').open=false
  present(panel)
  load()
}
