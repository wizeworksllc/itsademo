export const effects = ['embedded', 'zoom', 'voice', 'captions', 'highlights']
export const actions = ['click', 'type', 'select', 'hover', 'assert', 'focus', 'highlight', 'wide', 'pause']
export const tabActions = [...actions, 'signIn']
export const locators = ['button', 'link', 'heading', 'label', 'text', 'testId', 'css']

// A selector cannot tell us whether a click submits data. Treat all input
// on external pages as potentially state-changing, including on a retry.
export function externalInputs(project, origin) {
  if (new URL(project.url).href === origin+'/forma.html') return false
  return project.scenes.some(scene=>scene.steps.some(step=>['click','type','select'].includes(step.action)))
}

export function step(action, value = '', by = 'button', input = '') {
  return { action, by, value, input, duration: 1400 }
}

export function sample(origin,example='Brand refresh') {
  return {
    name: 'Create a project', url: origin + '/forma.html',
    embedded: false, zoom: true, voice: false, captions: false, highlights: true,
    scenes: [
      { name: 'Open the gallery', line: 'Start in the project gallery.', steps: [
        step('assert', 'Projects', 'heading'), step('pause')
      ] },
      { name: 'Name the project', line: 'Choose New project and enter a name.', steps: [
        step('click', 'New project'), step('focus', 'Project name', 'label'),
        step('type', 'Project name', 'label', example), step('pause')
      ] },
      { name: 'Save and verify', line: 'Create the project and check that it appears in the gallery.', steps: [
        step('wide'), step('click', 'Create project'), step('assert', example, 'heading'),
        step('highlight', example, 'heading'), step('pause')
      ] }
    ]
  }
}

export function blank() {
  return {
    name: 'Untitled demo', url: '', embedded: false, zoom: true, voice: false,
    captions: false, highlights: true,
    scenes: [{ name: 'Opening scene', line: '', steps: [step('pause')] }]
  }
}

// Portable drafts contain only editor fields. Never drop unknown CLI or review controls.
export function readDraft(input) {
  const draft=readEditable(input)
  toScenario(draft)
  return draft
}

// An in-progress Workspace project can have unfinished actions and an empty URL.
export function readEditable(input) {
  function shape(obj, keys) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj) ||
        Object.keys(obj).some(key => !keys.includes(key)))
      throw Error('Expected a Workspace project. Full CLI scripts must be edited in the CLI.')
  }
  function string(value, limit) {
    if (typeof value !== 'string' || value.length > limit) throw Error('Invalid or oversized text field.')
    return value
  }
  function array(value, limit) {
    if (!Array.isArray(value) || !value.length || value.length > limit)
      throw Error('Check the number of scenes and steps.')
    return value
  }
  shape(input, ['name','url','scenes', ...effects])
  const draft = blank()
  draft.name = string(input.name,90)
  draft.url = string(input.url,2048)
  for (const key of effects) {
    if (!(key in input)) continue
    if (typeof input[key] !== 'boolean') throw Error('Expected a presentation switch.')
    draft[key] = input[key]
  }
  let position=0
  draft.scenes = array(input.scenes, 60).map((scene,sceneIndex) => {
    shape(scene, ['name','line','steps'])
    const steps = array(scene.steps, 100).map((item,stepIndex) => {
      position++
      try{return readStep(item)}catch(error){
        error.message='Scene '+(sceneIndex+1)+' · Step '+(stepIndex+1)+' · '+error.message
        error.stepNumber=position
        throw error
      }
    })
    function readStep(item){
      shape(item, ['action','value','by','input','duration'])
      const result = step(item.action, string(item.value ?? '',512),
        item.by ?? 'button', string(item.input ?? '',2048))
      if (!tabActions.includes(item.action) || !locators.includes(result.by))
        throw Error('Unknown action or locator.')
      if (item.action === 'signIn' && (result.input || result.value))
        throw Error('Private sign-in cannot contain text or a target. Sign in directly in your tab.')
      if ('duration' in item) {
        if (!Number.isInteger(item.duration)) throw Error('Invalid step duration.')
        result.duration = item.duration
      }
      return result
    }
    return { name:string(scene.name,90), line:string(scene.line ?? '',180), steps }
  })
  return draft
}

export function toScenario(project) {
  return compileProject(project,false)
}

// Validation only. A tab checkpoint must never be silently omitted from a
// cloud, device or CLI run.
export function readTabDraft(input) {
  const draft=readEditable(input)
  compileProject(draft,true)
  return draft
}

function compileProject(project,tab) {
  const { name, url, embedded, zoom, highlights, voice, captions, scenes } = project
  if (!name.trim()) throw Error('Give your demo a name.')
  let address
  try { address = new URL(url) } catch { throw Error('Enter a complete starting URL.') }
  if (!['https:', 'http:'].includes(address.protocol) || address.username || address.password)
    throw Error('Use an HTTP or HTTPS URL without credentials.')
  if (!scenes.length) throw Error('Add a scene.')
  if (project.brand && !/^[a-f0-9]{64}$/.test(project.brand.id)) throw Error('Choose a saved brand.')
  return {
    name: name.trim(), viewport: { width: 1440, height: 810 }, embedded, zoom,
    ...(project.brand ? {brand:'brand-' + project.brand.id + '/brand.json'} : {}),
    highlights, voice, captions: captions ? 'burn' : 'off',
    scenes: scenes.map((scene, index) => {
      if (!scene.name.trim()) throw Error(`Name scene ${index + 1}.`)
      if (!scene.steps.length) throw Error(`Add a step to “${scene.name}”.`)
      const steps = index ? [] : [{ action: 'navigate', url: address.href }]
      if ((voice || captions) && scene.line.trim()) {
        const text = scene.line.trim()
        if (text.length > 180) throw Error('Limit each scene to 180 characters of narration.')
        steps.push(voice ? { action: 'narrate', text, wait: true }
          : { action: 'caption', text, duration: Math.max(2200, text.length * 60), wait: true })
      }
      for (const [i, item] of scene.steps.entries()) {
        const { action, by, value, input, duration } = item
        const position = `“${scene.name}”, step ${i + 1}`
        const result = { action }
        if (action === 'signIn') {
          if (!tab) throw Error('Use the browser extension for a scenario with a private sign-in step.')
          continue
        }
        if (!actions.includes(action)) throw Error(`Unknown action in ${position}.`)
        if (action === 'pause') {
          if (!Number.isInteger(duration) || duration < 1 || duration > 600000)
            throw Error(`Enter 1 to 600000 milliseconds in ${position}.`)
          result.duration = duration
        } else if (action !== 'wide') {
          if (!locators.includes(by) || !value.trim()) throw Error(`Enter a target in ${position}.`)
          result.target = ['button', 'link', 'heading'].includes(by)
            ? { role: by, name: value.trim() } : { [by]: value.trim() }
          if (action === 'type' || action === 'select') {
            if (!input.trim()) throw Error(`Enter a value in ${position}.`)
            if (action === 'type') Object.assign(result, { text: input, delay: 85 })
            else Object.assign(result, { label: input, showMenu: true })
          }
          if (action === 'focus') Object.assign(result, { zoom: 1.55, duration: 700 })
          if (action === 'highlight') result.duration = 1200
        }
        steps.push(result)
      }
      return { name: scene.name.trim(), steps }
    })
  }
}
