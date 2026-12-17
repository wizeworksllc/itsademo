const $=name=>document.getElementById('resource-'+name)
const labels={API:'App data (API)',script:'Page features',stylesheet:'Page layout',image:'Pictures',
  font:'Fonts',media:'Audio or video',other:'Other request'}

export function connections([site,...saved],suggestions,save,inspect,fromTake=false) {
  const panel=$('panel'),list=$('list'),input=$('origin')
  const selected=new Set(saved),rows=new Map()
  const error=message=>{
    $('error').textContent=message
    $('error').hidden=!message
  }
  function change() {
    error('')
    const dirty=selected.size!==saved.length || saved.some(origin=>!selected.has(origin))
    $('save').disabled=!dirty || !!input.value
    $('inspect').hidden=fromTake || dirty || !!input.value
    $('hint').textContent=input.value?'Choose Add, then Save. Use only the site address, without a page name or private link.':
      dirty?'Save to apply your choices to future recordings of this project. A running take keeps its original connections.':
      fromTake?'A blocked site may be unrelated to the problem. Select only sites you trust and need. Saving won’t change a video or repeat any actions.':
      suggestions.length?'Select only the sites needed for what was missing, then choose Save. Leave unfamiliar sites unchecked.':
      'Choose Check site to look for missing connections. Recording stays off until you choose Start recording.'
  }
  function row(origin,detail) {
    if (rows.has(origin)) return
    const label=document.createElement('label'),box=document.createElement('input')
    const name=document.createElement('span'),note=document.createElement('small')
    name.textContent=origin
    note.textContent=detail
    name.append(note)
    box.type='checkbox'
    box.checked=selected.has(origin)
    box.onchange=()=>{
      if (box.checked && selected.size>=15) {
        box.checked=false
        return error('Choose up to 15 sites.')
      }
      if (box.checked) selected.add(origin)
      else selected.delete(origin)
      change()
    }
    label.append(box,name)
    list.append(label)
    rows.set(origin,box)
  }
  $('site').textContent=site
  $('help').href=fromTake?'/site-connections#after':'/site-connections'
  list.replaceChildren()
  for (const origin of saved) row(origin,'Currently allowed')
  for (const {origin,kinds} of suggestions)
    row(origin,'Blocked · '+kinds.map(kind=>labels[kind]??labels.other).join(', '))
  input.value=''
  input.oninput=change
  $('add').onsubmit=e=>{
    e.preventDefault()
    const raw=input.value.trim()
    const url=URL.parse(raw)
    if (!url || !/^https:\/\/[a-z0-9.-]+\/?$/i.test(raw) || url.origin===site || !url.hostname.includes('.'))
      return error('Enter another site’s address, like https://images.example.com. Leave out everything after the site name.')
    if (selected.has(url.origin)) return error('This site is already selected.')
    if (selected.size>=15) return error('Choose up to 15 sites.')
    selected.add(url.origin)
    row(url.origin,'Added by you')
    rows.get(url.origin).checked=true
    input.value=''
    change()
    rows.get(url.origin).focus()
  }
  $('cancel').onclick=()=>panel.close()
  $('inspect').onclick=()=>{
    try {inspect();panel.close()} catch (e) {error(e.message)}
  }
  $('save').onclick=async()=>{
    const controls=[...panel.querySelectorAll('button,input')]
    for (const control of controls) control.disabled=true
    panel.oncancel=e=>e.preventDefault()
    $('save').textContent='Saving…'
    try {
      await save([...selected])
      panel.close()
    } catch (e) {
      error(e.status>=500?'Could not save connections. Try again.':e.message)
    } finally {
      panel.oncancel=null
      for (const control of controls) if (control!==$('inspect')) control.disabled=false
      $('save').textContent='Save'
    }
  }
  panel.onclose=()=>{
    list.replaceChildren()
    input.value=''
    $('add').onsubmit=input.oninput=$('save').onclick=$('inspect').onclick=null
  }
  change()
  panel.showModal()
}
