import { checkReport } from './evidence.mjs'
import { esc,ic,when } from './desk-ui.mjs'
import { watchAccess } from './watch-access.mjs'
import { setMoments,downloadReport } from './review-markers.mjs'

// Leave the originating list or unsaved editor mounted while a take is open.
export function reviewRecording({job,title,post,media,edit,mask,changed,onClose}) {
 const panel=document.createElement('dialog')
 panel.id='project-review'
 panel.setAttribute('aria-labelledby','review-title')
 panel.innerHTML=`<header>
   <div><h2 id="review-title">${esc(title)}</h2><small>${job.assembled?'Assembly':'Recording'} · ${when(job.time)} · ${Number(job.seconds).toFixed(1)} s</small></div>
   <button class="plain" aria-label="Close review" autofocus>${ic('close')}</button>
  </header>
  <p role="status">Checking recording…</p>
  <div class="review-body" hidden>
    <video id="review-video" controls playsinline aria-label="Workspace video"></video>
    <div class="moments"></div>
  </div>
  <div class="review-actions row" hidden>
    <a id="take-download" class="button primary" download>${ic('download')} Download MP4</a>
    <button id="take-report">${ic('download')} Report</button>
    ${mask?'<button id="take-mask">Mask details</button>':''}
    ${edit&&(!job.assembled||job.editSource!=null)?'<button id="take-edit">'+ic('film')+(job.assembled?' Open current edit':' Edit video')+'</button>':''}
  </div>
  <section id="sharing" class="row" hidden aria-label="Recording visibility"></section>`
 const pick=selector=>panel.querySelector(selector)
 const video=pick('video'),status=pick('p')
 const access=watchAccess(pick('#sharing'),post,changed)
 pick('header button').onclick=()=>panel.close()
 panel.onclose=()=>{
  access.close()
  video.onerror=video.ontimeupdate=null
  video.pause()
  video.removeAttribute('src')
  video.load()
  panel.remove()
  onClose()
 }
 document.body.append(panel)
 panel.showModal()
 post('jobs/'+job.id+'/report').then(data=>{
  if(!panel.open)return
  const report=checkReport(data)
  if(report.output.sha256!==job.checksum)throw Error('The video and report do not match.')
  setMoments(pick('.moments'),video,report)
  pick('#take-report').onclick=()=>downloadReport(report,job.id)
  pick('#take-download').href=media(job,'download')
  if(mask)pick('#take-mask').onclick=()=>{video.pause();mask(job,report,video)}
  if(pick('#take-edit'))pick('#take-edit').onclick=()=>{panel.close();edit(job)}
  status.hidden=true
  pick('.review-body').hidden=pick('.review-actions').hidden=false
  video.onerror=()=>{
   status.textContent='Playback unavailable. Download the MP4 or reopen the recording to retry.'
   status.hidden=false
  }
  video.src=media(job,'movie')
  access.show(job.id)
 }).catch(error=>{status.textContent=error.message||'Recording unavailable.'})
}
