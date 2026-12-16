import { icon } from './ui.mjs'
import { sample, toScenario, step, actions, locators } from './model.mjs'

const $ = selector => document.querySelector(selector)
const fixture = () => sample(location.origin)
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b)
const encode = obj => JSON.stringify(obj,null,2) + '\n'

export function button(label, symbol, handler) {
  const el = document.createElement('button')
  el.title = label
  el.setAttribute('aria-label', label)
  el.innerHTML = icon(symbol)
  el.onclick = handler
  return el
}

export function download(name, content) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type: 'application/json' }))
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
// Both Studios use the same authoring controls and CLI export. The host owns
// persistence, project selection, recording access and optional brand artwork.
export function setupEditor({persist,checkpoint,portable,bundle}) {
  let project, selected = 0, scriptMode = false
  const scene = () => project.scenes[selected]
  const isSample = () => JSON.stringify(project) === JSON.stringify(fixture())
  const number = index => String(index + 1).padStart(2, '0')
  const controls = [
    ['embedded','frame','Embedded frame','Place the app inside a branded frame.'],
    ['zoom','zoom','Camera zoom','Apply Focus and Wide steps.'],
    ['voice','voice','Voice','Use the CLI’s local speech model.'],
    ['captions','captions','Captions','Burn scene text into the video.'],
    ['highlights','cursor','Highlights','Show click rings and callouts.']
  ]

  function update() {
    persist(project)
    timeline()
    const hasLine = project.scenes.some(s => s.line.trim())
    $('#tip').textContent = (project.voice || project.captions) && !hasLine
      ? 'Enter scene text to use voice or captions.'
      : !project.voice && !project.captions ? 'Scene text stays in this draft while voice and captions are off.' : ''
    $('#json').classList.remove('invalid')
    try {
      $('#json').textContent = JSON.stringify(toScenario(project), null, 2)
    } catch (error) {
      $('#json').textContent = error.message
      $('#json').classList.add('invalid')
    }
    $('#caption').textContent = scriptMode
      ? 'Generated JSON updates as you edit. Validate it in the CLI before recording.'
      : isSample() ? 'Original Forma recording  ·  3 scenes  ·  12 seconds'
      : 'This is the original Forma sample. Switch to Script to see your edits.'
  }

  function mode(showScript) {
    scriptMode = showScript
    if (showScript) $('video').pause()
    $('#preview').setAttribute('aria-pressed', String(!showScript))
    $('#script').setAttribute('aria-pressed', String(showScript))
    $('video').hidden = showScript
    $('#json').hidden = !showScript
    update()
  }
  $('#preview').onclick = () => mode(false)
  $('#script').onclick = () => mode(true)

  function sorting(items, index, kind) {
    const group = document.createElement('div')
    group.className = 'tools'
    for (const [icon, offset] of [['up', -1], ['down', 1], ['delete', 0]]) {
      const target = index + offset
      const label = offset ? `Move ${kind} ${index + 1} ${icon}` : `Delete ${kind} ${index + 1}`
      const el = button(label, icon, () => {
        const [moved] = items.splice(index, 1)
        if (offset) items.splice(target, 0, moved)
        if (kind === 'scene') selected = Math.min(target, items.length - 1)
        renderScene()
      })
      el.disabled = target < 0 || target >= items.length || (!offset && items.length === 1)
      group.append(el)
    }
    return group
  }

  function select(values, current, title, handler) {
    const el = document.createElement('select')
    el.setAttribute('aria-label', title)
    for (const value of values) el.add(new Option(value === 'testId' ? 'Test ID'
      : value === 'css' ? 'CSS' : value[0].toUpperCase() + value.slice(1), value))
    el.value = current
    el.onchange = () => handler(el.value)
    return el
  }

  function field(title, value, handler, numeric = false) {
    const el = document.createElement('input')
    el.type = numeric ? 'number' : 'text'
    el.setAttribute('aria-label', title)
    el.autocomplete = 'off'
    el.placeholder = title
    el.value = value
    el.oninput = () => { handler(el.value); update() }
    return el
  }

  function renderStep(item, i) {
    const line = document.createElement('div')
    line.className = 'step'
    line.append(select(actions, item.action, 'Action ' + (i + 1), value => {
      item.action = value
      if (value === 'select' || value === 'type') item.by = 'label'
      renderScene()
      document.querySelectorAll('.step > select')[i].focus()
    }))
    const detail = document.createElement('div')
    detail.className = 'detail'
    if (item.action === 'pause') {
      detail.append(field('Duration', item.duration, value => { item.duration = Number(value) }, true), 'ms')
    } else if (item.action === 'wide') {
      detail.append('Return to full view')
    } else {
      detail.append(select(locators, item.by, 'Find by', value => { item.by = value; update() }),
        field('Target', item.value, value => { item.value = value }))
      if (['type','select'].includes(item.action)) {
        detail.append(field(item.action === 'type' ? 'Text to type' : 'Option label',
          item.input, value => { item.input = value }))
      }
    }
    line.append(detail, sorting(scene().steps, i, 'step'))
    return line
  }

  const frames = [1,6,11]
  const starts = [0,2.1,7.4]
  function choose(i) {
    selected = i
    if (isSample() && !scriptMode) $('video').currentTime = starts[i]
    renderScene()
  }
  function timeline() {
    const rail = $('#timeline')
    const original = isSample()
    const offset = rail.scrollLeft
    rail.replaceChildren(...project.scenes.map((part,i) => {
      const el = document.createElement('button')
      const markers = document.createElement('span')
      if (original) {
        const img = document.createElement('img')
        img.src = '/frame-' + frames[i] + '.png'
        img.alt = ''
        markers.append(img)
      } else {
        const glyph = {focus:'zoom',wide:'frame',highlight:'cursor',pause:'pause',assert:'check',
          click:'cursor',type:'terminal',select:'down',hover:'cursor'}
        for (const item of part.steps.slice(0,5)) markers.insertAdjacentHTML('beforeend',icon(glyph[item.action]))
        if (part.steps.length > 5) markers.append('…')
      }
      const label = document.createElement('b')
      label.textContent = number(i) + '   ' + (part.name || 'Untitled')
      const line = document.createElement('small')
      line.textContent = part.line && (project.voice || project.captions) ? part.line :
        part.steps.map(s => s.action).join(' · ')
      el.append(markers,label,line)
      el.title = label.textContent + '  /  ' + line.textContent
      el.setAttribute('aria-pressed', String(i === selected))
      el.onclick = () => {
        choose(i)
        $('#timeline [aria-pressed=true]').focus({preventScroll:true})
      }
      return el
    }))
    rail.scrollLeft = offset
  }

  function renderScene() {
    $('#scenes').replaceChildren(...project.scenes.map((s, i) => {
      const item = document.createElement('button')
      item.innerHTML = `<span>${number(i)}</span><div></div><small>${s.steps.length} ${s.steps.length === 1 ? 'step' : 'steps'}${i === 0 ? ' + navigation' : ''}</small>`
      item.querySelector('div').textContent = s.name || 'Untitled scene'
      if (i === selected) item.setAttribute('aria-current', 'step')
      item.onclick = () => {
        choose(i)
        $('#scenes [aria-current]').focus({ preventScroll: true })
        if (matchMedia('(max-width: 760px)').matches) $('.editor').scrollIntoView({block:'start'})
      }
      return item
    }))
    $('#count').textContent = project.scenes.length
    $('.index').textContent = number(selected)
    $('#scene-name').value = scene().name
    $('#line').value = scene().line
    $('#sort').replaceChildren(sorting(project.scenes, selected, 'scene'))
    $('#steps').replaceChildren(...scene().steps.map(renderStep))
    update()
    const rail = $('#timeline')
    const active = rail.children[selected]
    if (active.offsetLeft < rail.scrollLeft || active.offsetLeft + active.offsetWidth > rail.scrollLeft + rail.clientWidth)
      rail.scrollLeft = active.offsetLeft
  }

  function openDraft(draft) {
    project = draft
    selected = 0
    $('#name').value = project.name
    $('#url').value = project.url
    $('#effects').replaceChildren(...controls.map(([key, symbol, title, description]) => {
      const el = document.createElement('label')
      el.innerHTML = icon(symbol) + `<span>${title}</span><input type="checkbox" role="switch" aria-label="${title}"><small>${description}</small>`
      const input = el.querySelector('input')
      input.id = 'switch-'+key
      input.checked = project[key]
      input.onchange = () => { project[key] = input.checked; update() }
      return el
    }))
    $('video').pause()
    $('video').currentTime = 0
    renderScene()
    mode(!isSample())
  }

  for (const id of ['name', 'url']) {
    $('#' + id).oninput = event => { project[id] = event.target.value; update() }
  }
  $('#line').oninput = event => { scene().line = event.target.value; update() }
  $('#scene-name').oninput = event => {
    scene().name = event.target.value
    $('#scenes [aria-current] div').textContent = scene().name || 'Untitled scene'
    update()
  }
  $('#add-scene').onclick = () => {
    selected = project.scenes.push({ name: 'New scene', line: '', steps: [step('pause')] }) - 1
    renderScene()
    $('#scene-name').select()
  }
  for (const [id, action] of [['add-step','click'],['focus-step','focus'],['callout','highlight']]) {
    $('#' + id).onclick = () => {
      scene().steps.push(step(action))
      renderScene()
      $('.step:last-child input').focus()
    }
  }

  $('#export').onclick = () => {
    if ($('#json').classList.contains('invalid')) {
      mode(true)
      $('#json').focus()
      return
    }
    $('#voice-note').hidden = !project.voice
    $('#single-help').hidden = $('#save').hidden = $('#copy').hidden = !!project.brand
    $('#zip-help').hidden = $('#bundle').hidden = !project.brand
    $('#export-error').hidden = true
    $('#copy').innerHTML = icon('copy') + 'Copy script'
    $('#handoff').showModal()
  }
  $('#project-file').onclick = async () => {
    try {
      download('demo.itsademo.json',encode(await portable(project)))
    } catch (error) {
      mode(true)
      $('#json').textContent = error.message
      $('#json').classList.add('invalid')
      $('#json').focus()
    }
  }
  $('#bundle').onclick = async () => {
    if (!bundle) return
    const snapshot = structuredClone(project)
    $('#bundle').disabled = true
    try {
      const zip = await bundle(snapshot)
      if (!$('#handoff').open || !same(snapshot,project)) return
      checkpoint()
      download('demo.zip',zip)
    } catch (error) {
      $('#export-error').textContent = error.message
      $('#export-error').hidden = false
    } finally { $('#bundle').disabled = false }
  }
  $('#save').onclick = () => {
    checkpoint()
    download('demo.json',encode(toScenario(project)))
  }
  $('#copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(encode(toScenario(project)))
      checkpoint()
      $('#copy').textContent = 'Copied'
    } catch { $('#copy').textContent = 'Use download' }
  }

  return {openDraft,mode,update,choose}
}
