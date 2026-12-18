import { offsets } from './evidence.mjs'
import { lengthOf } from './cut-plan.mjs'

const clock=seconds=>Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0')

export function markers(report) {
  if (report.kind==='assembly') {
    let frame=0
    return report.clips.map(c=>{
      const at=frame/30
      frame+=lengthOf(c)
      return {at,name:c.title}
    })
  }
  if (report.kind==='imported' && report.tabTiming) {
    const verbs={click:'Click',type:'Enter text',select:'Select',hover:'Hover',assert:'Verify',focus:'Zoom in',highlight:'Highlight',wide:'Zoom out',pause:'Wait'}
    const seek=ms=>Math.min(ms/1000,(report.frames-1)/report.fps)
    let index=0
    return report.tabTiming.flatMap(({name,steps},i)=>[
      {at:i?seek(steps[0].at):0,name:name||'Scene '+(i+1),scene:true},
      ...steps.map(({action,at})=>({at:seek(at),name:++index+'. '+verbs[action],step:true}))
    ])
  }
  // Legacy extension recordings and ordinary MP4s have no step timeline.
  if (report.kind!=='run') return []
  const starts=report.sceneTiming?.starts
  const times=offsets(report,report.output.seconds)
  const scenes=[]
  report.steps.forEach((step,i)=>{
    if (step.step!==1) return
    const frame=starts?.[scenes.length]
    scenes.push({at:Number.isInteger(frame)?frame/30:times[i]??0,name:step.scene})
  })
  return scenes
}

export function setMoments(group,video,report) {
  const points=markers(report)
  group.hidden=!points.length
  const heading=document.createElement('b')
  heading.textContent=report.tabTiming?'Scenes and steps':report.kind==='run'?'Scenes':'Chapters'
  const buttons=points.map(({at,name,scene,step})=>{
    const button=document.createElement('button'),time=document.createElement('time')
    if (scene) button.className='scene-jump'
    if (step) button.className='step-jump'
    time.textContent=clock(at)+(step||scene?'.'+String(Math.round(at*1000)%1000).padStart(3,'0'):'')
    button.append(time,name)
    button.onclick=()=>{video.currentTime=at}
    return button
  })
  group.replaceChildren(heading,...buttons)
  let active
  video.ontimeupdate=()=>{
    const index=points.findLastIndex(point=>point.at<=video.currentTime+.01)
    const next=buttons[index]
    if(next===active)return
    active?.removeAttribute('aria-current')
    active=next
    if(!active)return
    active.setAttribute('aria-current','true')
    if(video.paused||group.matches(':hover,:focus-within'))return
    const row=active.getBoundingClientRect(),bounds=group.getBoundingClientRect()
    if(row.bottom>bounds.bottom||row.top<bounds.top+heading.offsetHeight)
      group.scrollTop+=row.top-bounds.top-bounds.height/2
  }
  video.ontimeupdate()
}

export function downloadReport(report,id) {
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}))
  a.download='recording-'+id.slice(0,8)+'.run.json'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
