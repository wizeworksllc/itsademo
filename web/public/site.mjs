import { icon } from './ui.mjs'
const $ = selector => document.querySelector(selector)
const video = $('video')
const player = $('#player')
const seek = $('#seek')
const menu = $('.menu')
if(location.origin==='http://127.0.0.1:4174'){
  const bridge=$('#dev-workspace')
  bridge.href='http://127.0.0.1:4175/workspace'
  bridge.hidden=false
}
$('#guide-skip').onclick=e=>{
  e.preventDefault()
  $('#verify-script').focus({preventScroll:true})
  $('#verify-script').scrollIntoView({block:'center'})
}
for(const command of document.querySelectorAll('#guide pre')){
  const copy=document.createElement('button')
  copy.textContent='Copy'
  copy.setAttribute('aria-label','Copy '+command.textContent)
  const row=document.createElement('div')
  row.className='cli-command'
  command.before(row)
  row.append(command,copy)
  copy.onclick=async()=>{
    try{
      await navigator.clipboard.writeText(command.textContent)
      copy.textContent='Copied'
    }catch{
      const range=document.createRange()
      range.selectNodeContents(command)
      getSelection().removeAllRanges()
      getSelection().addRange(range)
      copy.textContent='Copy manually'
    }
    setTimeout(()=>copy.textContent='Copy',2500)
  }
}
function closeMenu() {
  menu.setAttribute('aria-expanded', 'false')
  $('#nav').classList.remove('open')
}
menu.onclick = () => {
  const open = $('#nav').classList.toggle('open')
  menu.setAttribute('aria-expanded', String(open))
}
$('#nav').onclick = closeMenu
document.addEventListener('keydown', event => { if (event.key === 'Escape') closeMenu() })
const time = seconds => '0:' + String(Math.floor(seconds)).padStart(2, '0')
function sync() {
  if (!video.duration) return
  $('#duration').textContent = time(video.duration)
  $('#current').textContent = time(video.currentTime)
  seek.max = video.duration
  seek.value = video.currentTime
  seek.style.setProperty('--played', 100 * video.currentTime / video.duration + '%')
  $('.pointer').hidden = video.currentTime > .02 || !video.paused
}
function toggle() {
  if (video.paused) video.play().catch(() => { video.controls = true; $('.hit').hidden = true })
  else video.pause()
}
for (const event of ['timeupdate', 'loadedmetadata', 'seeked', 'ended']) video.addEventListener(event, sync)
sync()
function status() {
  $('#toggle').innerHTML = icon(video.paused ? 'play' : 'pause')
  $('#toggle').setAttribute('aria-label', video.paused ? 'Play' : 'Pause')
  $('#watch').innerHTML = video.paused ? icon('play') + 'Watch demo' : icon('pause') + 'Pause demo'
  sync()
}
video.onplay = video.onpause = status
$('#watch').onclick = () => {
  if (player.getBoundingClientRect().bottom > innerHeight) player.scrollIntoView({ block:'center' })
  toggle()
}
$('.hit').onclick = $('#toggle').onclick = toggle
seek.oninput = () => { video.currentTime = Number(seek.value) }
$('#speed').onclick = event => {
  const rates = [1, 1.5, 2, .5]
  video.playbackRate = rates[(rates.indexOf(video.playbackRate) + 1) % rates.length]
  event.currentTarget.textContent = video.playbackRate + '×'
}
$('#expand').onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen()
  else if (player.requestFullscreen) player.requestFullscreen()
  else video.webkitEnterFullscreen?.()
}
if (!document.fullscreenEnabled && !video.webkitEnterFullscreen) $('#expand').hidden = true

const examples = [
  ['Product tour', 'Show a feature in action', 'Walk through creating a project, from the first click to the finished gallery. Add a camera move to bring the project name into focus.'],
  ['Help center', 'Keep a tutorial current', 'Record how to change a notification setting. When the menu moves, check its label and run the same script again to refresh the guide.'],
  ['App review', 'Show what a permission enables', 'Use a test account to show the connection and the feature it unlocks. Handle sign-in privately with supervised capture, then check every frame before sharing.']
]
document.querySelectorAll('#topics button').forEach((btn, i) => {
  btn.onclick = () => {
    $('#topics [aria-pressed="true"]').setAttribute('aria-pressed', 'false')
    btn.setAttribute('aria-pressed', 'true')
    const [type, title, description] = examples[i]
    $('#type').textContent = type
    $('#example-title').textContent = title
    $('#description').textContent = description
  }
})
$('#topics button').click()
