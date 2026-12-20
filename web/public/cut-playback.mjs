import { lengthOf,matchCutFrame } from './cut-plan.mjs'
import { prepareCutPreview,attachPreview } from './cut-preview.mjs'

const $=id=>document.getElementById('playback-'+id)
const dialog=document.getElementById('cut-playback')
const stamp=n=>Math.floor(n/1800)+':'+((n%1800)/30).toFixed(2).padStart(5,'0')
const frame=side=>Math.max(0,Math.min(side.frames-1,Math.floor(side.movie.currentTime*30+.0001)))

function targetFrame(from,to) {
  if (!from) return {at:0,hint:''}
  if (from===to) return {at:frame(from),hint:''}
  const n=frame(from)
  const match=$('align').value==='source'
  if (match) {
    const at=matchCutFrame(from.plan.clips,to.plan.clips,n)
    if (at!==undefined) return {at,hint:'Matched footage at '+stamp(at)+'.'}
  }
  const note=match?'No unique frame match. ':''
  return n>=to.frames?{at:to.frames-1,hint:note+'Showing the last frame of this shorter cut.'}:
    {at:n,hint:note+'Kept the timestamp at '+stamp(n)+'.'}
}

export function setupCutPlayback(unmasked) {
  let sides=[],shown,job,options,timer
  function stopClock(){
    clearInterval(timer)
    $('elapsed').hidden=true
  }
  function refresh() {
    if (!shown) return
    const n=frame(shown)
    $('clock').textContent=stamp(n)+' / '+stamp(shown.frames)
    $('chapter').selectedIndex=shown.starts.findLastIndex(start=>start<=n)
    $('prev').disabled=n===0
    $('next').disabled=n===shown.frames-1
  }
  function seek(n) {
    if (!shown) return
    shown.movie.pause()
    shown.movie.currentTime=(Math.min(shown.frames-1,Math.max(0,n))+.5)/30
    refresh()
  }
  $('prev').onclick=()=>seek(frame(shown)-1)
  $('next').onclick=()=>seek(frame(shown)+1)
  $('chapter').onchange=()=>seek(shown.starts[$('chapter').selectedIndex])
  $('use').onclick=()=>{
    const index=shown.starts.findLastIndex(start=>start<=frame(shown))
    const {use}=options
    close()
    use(index)
  }
  const inspect=$('inspect')
  inspect.onchange=()=>{
    if (inspect.checked) shown.movie.pause()
    for (const side of sides) side.movie.controls=!inspect.checked
  }
  function close() {
    stopClock()
    job?.abort()
    shown=job=null
    for (const side of sides) {
      side.button.onclick=null
      side.movie.ontimeupdate=side.movie.onseeked=side.movie.onerror=null
      side.release?.()
      side.movie.controls=true
      side.movie.hidden=true
    }
    sides=[]
    options=null
    $('retry').onclick=null
    dialog.close()
  }
  $('back').onclick=$('close').onclick=close
  dialog.oncancel=e=>{e.preventDefault();close()}

  function message(text,label,retry) {
    $('use').hidden=true
    inspect.parentElement.hidden=true
    $('start').hidden=true
    $('message').hidden=false
    $('state').textContent=text
    stopClock()
    if(!label){
      const start=performance.now()
      const update=()=>{$('elapsed').textContent=Math.floor((performance.now()-start)/1000)+' s elapsed · You can cancel without losing edits.'}
      $('elapsed').hidden=false
      update()
      timer=setInterval(update,1000)
    }
    $('message').querySelector('progress').hidden=!!label
    $('retry').hidden=!label
    $('retry').textContent=label || ''
    $('retry').onclick=retry || null
    $('back').textContent=label?options.back:'Cancel preview'
    $('hint').textContent='Your draft is unchanged.'
  }
  function failed(side,text) {
    side.movie.onerror=null
    side.release?.()
    side.release=null
    side.movie.hidden=$('transport').hidden=true
    if (shown===side) shown=null
    message(text,'Retry',()=>show(side))
  }
  async function show(side,confirmed=false) {
    job?.abort()
    const task=job=new AbortController()
    const {movie,plan}=side
    const preparing=!side.release
    const resume=!inspect.checked && shown && !shown.movie.paused && !shown.movie.ended
    if (shown) {
      shown.movie.pause()
      shown.movie.hidden=true
    }
    for (const item of sides) item.button.setAttribute('aria-pressed',String(item===side))
    $('transport').hidden=true
    if (!side.release && !confirmed) {
      const exposed=plan.clips.flatMap((clip,i)=>unmasked(clip)?[i+1]:[])
      if (exposed.length) {
        message('Unmasked originals in '+(exposed.length===1?'chapter ':'chapters ')+exposed.join(', ')+'. Private details may be visible.',
          'Preview originals',()=>show(side,true))
        return
      }
    }
    try {
      if (!side.release) {
        message('Preparing '+(side===sides[0]?'the '+options.label.toLowerCase():'your current edit')+' with effects and sound…')
        const choice=$('start-chapter')
        choice.replaceChildren(new Option('Original position',''),...plan.clips.map((clip,i)=>new Option((i+1)+' · '+clip.title,String(i))))
        $('start').hidden=plan.clips.length<2
        const preview=await prepareCutPreview(plan,task.signal)
        if (job!==task) return
        side.release=attachPreview(movie,preview)
        side.separate=!!preview.text
      }
      const {at,hint}=!shown && options.start!==undefined?{at:options.start,hint:'Preview only. Your draft is unchanged.'}:targetFrame(shown,side)
      if (shown && shown!==side) {
        movie.muted=shown.movie.muted
        movie.volume=shown.movie.volume
        movie.playbackRate=shown.movie.playbackRate
      }
      shown=side
      movie.onerror=()=>{if (shown===side) failed(side,'This preview could not be played.')}
      $('chapter').replaceChildren(...plan.clips.map((clip,i)=>new Option((i+1)+' · '+clip.title,i)))
      stopClock()
      $('message').hidden=true
      inspect.parentElement.hidden=false
      movie.hidden=$('transport').hidden=false
      $('use').hidden=!options.use || side!==sides[0]
      $('back').textContent=options.back
      $('hint').textContent=[hint,side.separate?'Separate captions are available.':'',
        !hint && sides.length>1?'Switch cuts to compare this moment.':''].filter(Boolean).join(' ') || 'Your draft is unchanged.'
      movie.ontimeupdate=movie.onseeked=refresh
      const jump=preparing?$('start-chapter').value:''
      const position=jump===''?at:side.starts[Number(jump)]
      seek(position)
      if(jump!=='')$('hint').textContent='Starting at chapter '+(Number(jump)+1)+'. Your draft is unchanged.'
      if (resume && position<side.frames-1) {
        try {await movie.play()}
        catch {if (job===task && shown===side) $('hint').textContent='Press play to resume.'}
      }
    } catch (error) {
      if (job===task) failed(side,error.message)
    }
  }
  function version(plan,button,movie) {
    let start=0
    const starts=plan.clips.map(clip=>{
      const at=start
      start+=lengthOf(clip)
      return at
    })
    const side={plan,button,movie,starts,frames:start}
    button.onclick=()=>{if (button.getAttribute('aria-pressed')!=='true') show(side)}
    return side
  }
  return {close,open(cut,current,settings={}) {
    options={back:'Back to saved cuts',label:'Saved cut',...settings}
    $('saved').textContent=options.label
    $('a').setAttribute('aria-label',options.label+' preview')
    $('heading').textContent=cut.name
    inspect.checked=false
    $('align').value='source'
    sides=[version(cut,$('saved'),$('a'))]
    if (current?.clips.some(c=>!c.card)) sides.push(version(current,$('current'),$('b')))
    $('options').hidden=sides.length===1
    dialog.showModal()
    show(sides[0])
  }}
}
