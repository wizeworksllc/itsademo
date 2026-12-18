import { icon } from './ui.mjs'

const $ = id => document.getElementById(id)
const modes = [...document.querySelectorAll('input[name="capture-mode"]')]
const login = $('open-login')
const windowOption = $('include-window')
const start = $('start-run')

export function setupProfiles(request,refresh) {
  let item, site, timer, generation = 0
  function clear() {
    clearTimeout(timer)
    generation++
    item = null
  }
  function options() {
    return item.mode + (item.mode !== 'supervise' && windowOption.checked ? '-window' : '')
  }
  function draw() {
    const {mode,info,busy,problem} = item
    const manual = mode === 'supervise'
    const saved = mode === 'start-profile'
    const secure = site.protocol === 'https:'
    const unavailable = manual && info?.native === false
    $('window-choice').hidden = manual || !info?.native
    $('profile-info').hidden = !manual && !saved && !info?.open && !problem
    $('profile-site').textContent = info?.open ? 'Sign-in window open' :
      unavailable ? 'Windows required' : !secure ? 'HTTPS required' : site.origin
    $('profile-note').textContent = problem || (info?.open ?
      'Capture is off. Finish signing in, then close the dedicated Chrome window. Workspace will check again automatically.' :
      unavailable ? 'Supervised recording uses the Windows capture panel.' :
      !secure ? 'Set an HTTPS starting URL to use a dedicated Chrome profile.' :
      busy ? 'Checking the dedicated Chrome profile…' :
      manual ? 'Chrome opens with capture off. You control every click, including consent and any changes to your account.' :
      info?.found ? 'Profile found. Open Chrome to check your account if needed. Close its windows before recording.' :
      'Sign in through a separate Chrome window, then close it. Workspace will wait with capture off.')
    login.hidden = !secure || !saved || !!info?.open || !!problem
    login.disabled = !!busy
    login.textContent = info?.found ? 'Check sign-in' : 'Open sign-in'
    start.disabled = !!(busy || problem || info?.open || unavailable ||
      (!$('action-check').hidden && !$('allow-actions').checked) ||
      (saved && !info?.found) || (manual && !secure))
    start.innerHTML = (manual ? 'Open capture panel' : saved ? 'Run with profile' : 'Start recording') + ' ' + icon('arrow')
  }
  async function check(action='profile') {
    clearTimeout(timer)
    const token = ++generation
    const needsSite = item.mode !== 'start' && site.protocol === 'https:'
    item.busy = true
    item.problem = ''
    draw()
    try {
      const info = await request(item.key,action,needsSite ? {url:site.origin} : {})
      if (token !== generation) return
      if (needsSite && info.origin !== site.origin) throw Error('Profile site changed. Reopen Record.')
      item.info = info
      if (info.open) timer = setTimeout(()=>check(),900)
    } catch (err) {
      if (token !== generation) return
      item.problem = err.message + ' Reopen Record to retry.'
    }
    if (token !== generation) return
    item.busy = false
    draw()
  }
  function choose(mode) {
    $('allow-actions').checked = false
    item.mode = mode
    item.info = null
    item.warning = ''
    refresh(item)
    check()
  }
  for (const radio of modes) radio.onchange = () => choose(radio.value)
  $('allow-actions').onchange = draw
  login.onclick = () => check('login')
  windowOption.onchange = () => refresh(item)
  function open(target,key) {
    clear()
    item = target
    item.key = key
    site = new URL(item.draft.url)
    modes[0].checked = true
    windowOption.checked = false
    choose('start')
  }
  return {open,clear,options}
}
