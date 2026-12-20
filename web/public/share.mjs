import { typeOfTake } from './cut-plan.mjs'
import { captionPlan,captionWindow,timestamp } from './caption-plan.mjs'
const $ = id=>document.getElementById(id)
const modal = $('share')
const key = ()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('')
const date = at=>new Date(at).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})

async function request(owner,action,data={}) {
  if (!/^[a-f0-9]{64}$/.test(owner)) throw Error('Missing link key.')
  const response = await fetch('/studio-api/'+owner+'/link-'+action,{
    method:'POST',headers:{'Content-Type':'application/json','X-Itsademo':'studio'},
    body:JSON.stringify(data),cache:'no-store'
  })
  const result = await response.json()
  if (!response.ok) throw Error(result.error || 'Could not update this link.')
  return result.link
}

export function setupSharing({entry,save,takes}) {
  let meta,kind,selected,candidates,busy=false
  const textPanel=$('share-text')
  function savedTrack(run) {
    if (!run?.assembled || run.maskPlan) return
    return captionWindow(captionPlan(run.captions),0,Math.round(run.seconds*30))
  }
  function textOptions(run,link) {
    const shared=!!link?.track,track=shared?undefined:savedTrack(run)
    textPanel.hidden=!shared && !track
    $('share-include').checked=false
    const preview=$('share-preview'),list=preview.querySelector('ol')
    list.replaceChildren()
    preview.open=false
    if (textPanel.hidden) return
    const label=track?.burn?'Include searchable transcript':'Include closed captions and transcript'
    const count=shared?link.lines:track.cues.length
    const lines=count+(count===1?' line':' lines')
    const update=$('share-update')
    const before=link?$('share-live').querySelector('.share-end'):$('share-create')
    before.before(textPanel)
    $('share-opt').hidden=!!link
    $('share-opt').querySelector('span').textContent=label
    $('share-info').textContent=shared?'Transcript shared · '+lines+'. Anyone with this link can read the text.':
      track.burn?'Viewers can search the text. The captions are already part of the video.':
        'Anyone with the link can read the text and turn captions on or off.'
    preview.hidden=shared
    if (!shared) {
      preview.querySelector('summary').textContent='Preview '+lines
      for (const cue of track.cues) {
        const row=document.createElement('li'),time=document.createElement('time')
        time.textContent=timestamp(cue.start).slice(0,-1)
        row.append(time,cue.text)
        list.append(row)
      }
    }
    update.hidden=!link
    update.textContent=shared?'Stop sharing text':label
    update.classList.toggle('remove',shared)
    update.onclick=link?()=>perform(async()=>{
      if (entry()!==meta) throw Error('Reopen Share for this project.')
      const result=await request(meta.links[kind],'captions',{take:link.take,revision:link.revision,
        track:link.track,cues:shared?null:track.cues})
      show(result)
      status(shared?'Text removed from this link. Saved copies may remain.':'Text shared with viewers of this link.')
    }):null
  }
  $('share-source').onchange=()=>textOptions(candidates[$('share-source').selectedIndex].run)
  const status = message=>{ $('share-status').textContent = message }
  function ensureSaved() {
    if (!save()) throw Error('Browser storage changed or is full. Reload Workspace before managing links.')
  }
  async function revoke(target,type) {
    const owner = target.links?.[type]
    if (!owner) return
    ensureSaved()
    await request(owner,'revoke')
    delete target.links[type]
    ensureSaved()
  }
  async function replace(target,approval) {
    const owner = target.links?.approved
    if (!owner) return
    ensureSaved()
    const prior = target.approval
    let link
    try {
      link = await request(owner,'change',{from:prior.take,take:approval.take,sha256:approval.sha256})
    } catch (err) {
      // A lost response may still have committed the replacement.
      link = await request(owner,'status')
      if (link?.take!==approval.take) throw err
    }
    if (!link) {
      delete target.links.approved
      return
    }
    // Only restore if nobody else has since changed the linked take.
    return ()=>request(owner,'change',{from:approval.take,take:prior.take,sha256:prior.sha256})
  }
  function lock(value) {
    busy = value
    for (const button of modal.querySelectorAll('button')) button.disabled = busy
    $('share-new').inert = busy
  }
  async function perform(fn) {
    if (busy) return
    lock(true)
    try { await fn() }
    catch (error) { status(error.message+' Check Share again before relying on the link.') }
    finally { lock(false) }
  }
  modal.oncancel = event=>{ if (busy) event.preventDefault() }
  const describe = ({index,version,run})=>'Version '+(index+1)+(version.label?' · '+version.label:'')+
    ' · '+typeOfTake(run)+' · '+date(run.at)
  function show(link) {
    status('')
    const review = kind==='review'
    const found = takes(meta).find(item=>item.run.take===link.take)
    textOptions(found?.run,link)
    $('share-new').hidden = true
    $('share-live').hidden = false
    $('share-label').textContent = link.title
    $('share-details').textContent = (found ? describe(found) : 'Local recording')+
      ' · '+(link.expires?'Expires '+date(link.expires):'Active until revoked')
    $('share-url').value = $('share-open').href = location.origin+'/watch#'+link.token
    $('share-frame').hidden = review
    $('share-code').value = review ? '' : '<iframe src="'+location.origin+'/embed#'+link.token+
      '" title="ItsaDemo video" style="display:block;width:100%;aspect-ratio:16/9;border:0" allowfullscreen loading="lazy" referrerpolicy="no-referrer"></iframe>'
    if (review && selected && selected.take!==link.take)
      status('This link points to another take. Revoke it before creating a link for the selected take.')
    if (!review && meta.approval?.take!==link.take)
      status('This link differs from the saved approval. Revoke it and create a new link.')
  }
  async function render(type) {
    kind = type
    const review = kind==='review'
    $('share-approved').setAttribute('aria-pressed',String(!review))
    $('share-review').setAttribute('aria-pressed',String(review))
    $('share-explain').textContent = review ?
      'Anyone with this link can watch this take and leave feedback until it expires. Share it only with your reviewers.' :
      'The viewer and embed follow your approved take. Replacing approval updates both. Clearing approval revokes the link.'
    $('share-live').hidden = $('share-new').hidden = true
    status('Checking links…')
    const owner = meta.links?.[kind]
    if (owner) {
      const link = await request(owner,'status')
      if (link) return show(link)
      delete meta.links[kind]
      ensureSaved()
    }
    candidates = takes(meta).filter(({run})=>run.status==='complete' &&
      (review ? run.video || run.take===selected?.take :
        run.take===meta.approval?.take && run.video===meta.approval.sha256))
    if (!candidates.length)
      return status(review ? 'Open a completed take in Review and select Share after the video hash matches.' :
        'Open a completed take in Review and approve it first.')
    $('share-source').replaceChildren(...candidates.map((item,i)=>new Option(describe(item),String(i))))
    $('share-source').selectedIndex = Math.max(0,candidates.findIndex(item=>item.run.take===selected?.take))
    const single=candidates.length===1
    $('share-source').hidden=$('share-source').disabled=single
    $('share-only').hidden=!single
    $('share-only').textContent=single?describe(candidates[0]):''
    textOptions(candidates[$('share-source').selectedIndex].run)
    $('share-title').value = review ? 'Demo for review' : 'Product walkthrough'
    $('title-setting').open=false
    $('share-title').oninput=()=>{$('viewer-name').textContent=$('share-title').value.trim()||'Enter a title'}
    $('share-title').oninput()
    $('share-days').lastElementChild.disabled = review
    $('share-days').value = review?'7':'0'
    $('share-new').hidden = false
    status(owner ? 'The previous link is no longer active.' : '')
  }
  function open(item) {
    meta = entry()
    selected = item
    $('movie').pause()
    modal.showModal()
    perform(()=>render(item && item.take!==meta.approval?.take ? 'review' :
      meta.approval || meta.links?.approved ? 'approved':'review'))
  }
  $('share-links').onclick = ()=>open()
  $('share-approved').onclick = ()=>perform(()=>render('approved'))
  $('share-review').onclick = ()=>perform(()=>render('review'))
  $('share-create').onclick = ()=>perform(async ()=>{
    const {run} = candidates[$('share-source').selectedIndex]
    const title = $('share-title').value.trim()
    if(!title){$('title-setting').open=true;$('share-title').focus()}
    if (!title) return status('Enter a title for the viewer.')
    if (entry()!==meta || meta.links?.[kind]) throw Error('Reopen Share to refresh this project.')
    if (run.maskPlan && !confirm('This link will show the original video without your privacy masks. Share the original?')) return
    const cues=$('share-include').checked?savedTrack(run)?.cues:undefined
    const owner = key()
    meta.links ??= {}
    // Persist the management key before sending so a lost response can be recovered.
    meta.links[kind] = owner
    ensureSaved()
    status('Verifying the recording…')
    const link = await request(owner,'create',{kind,title,days:Number($('share-days').value),
      take:run.take,sha256:run.video || selected?.sha256,cues}).catch(async error=>{
        const current = await request(owner,'status')
        if (current) return current
        delete meta.links[kind]
        ensureSaved()
        throw error
      })
    show(link)
  })
  $('share-revoke').onclick = ()=>perform(async ()=>{
    if (!confirm('Revoke this link? People with the link will lose access to new playback.')) return
    await revoke(meta,kind)
    await render(kind)
    status('Link revoked. Any copies already saved or buffered may still play.')
  })
  for (const [id,input] of [['copy-link','share-url'],['copy-frame','share-code']]) {
    $(id).onclick = async ()=>{
      try {
        await navigator.clipboard.writeText($(input).value)
        status(input==='share-url'?'Viewing link copied.':'Embed code copied.')
      } catch {
        $(input).select()
        status('Copy the selected text using your keyboard.')
      }
    }
  }
  return {open,replace,revoke}
}
