import './ui.mjs'
import { sample, toScenario } from './model.mjs'
const menu = document.querySelector('.menu')
menu.onclick = () => menu.setAttribute('aria-expanded',document.querySelector('#nav').classList.toggle('open'))
document.addEventListener('keydown', e => { if (e.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') menu.click() })
const video = document.querySelector('video')
const shots = [...document.querySelectorAll('#shots button')]
for (const button of shots) button.onclick = () => {
  video.currentTime = Number(button.dataset.time)
  video.play()
}
video.ontimeupdate = () => {
  const active = shots.findLast(item => Number(item.dataset.time) <= video.currentTime)
  shots.forEach(item => item.setAttribute('aria-current',item === active))
}
video.ontimeupdate()
const draft = sample(location.origin)
draft.captions = true
for (const [id, data, filename] of [['draft',draft,'demo.itsademo.json'],['scenario',toScenario(draft),'demo.json']]) {
  document.getElementById(id).onclick = () => {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'}))
    link.download = filename
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href),30000)
  }
}
document.querySelector('#copy-example').onclick=async()=>{
  const request=document.querySelector('.recipe blockquote'), status=document.querySelector('#copy-outcome')
  try{
    await navigator.clipboard.writeText(request.textContent.replace(/^“|”$/g,''))
    status.textContent='Copied. Paste into your existing conversation.'
  }catch{
    getSelection().selectAllChildren(request)
    status.textContent='Example selected. Use Copy to keep it.'
  }
}
