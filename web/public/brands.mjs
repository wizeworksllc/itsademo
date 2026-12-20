import { starter, builtin, colors, defaults, loadKit, storeKit, validate, png, profile } from './brand-kit.mjs'

const $ = id => document.getElementById(id)
function jumpToBrandSection(selector){
  const section=document.querySelector('#brands '+selector)
  section.querySelector('button').focus({preventScroll:true})
  section.scrollIntoView({block:'start'})
}
$('brand-to-identity').onclick=()=>jumpToBrandSection('.brand-inspector')
$('brand-to-preview').onclick=()=>jumpToBrandSection('.brand-workspace')
const inputs = ['name','font','intro','title','subtitle','ending','outro','transition',...defaults]
const status = message => { $('brand-status').textContent = message }
const labels = {accent:'Accent',ink:'Text',background:'Frame',highlight:'Highlight',
  embedded:'Embedded frame',zoom:'Camera zoom',highlights:'Highlights',captions:'Captions'}
const read = el => el.type === 'checkbox' ? el.checked : el.value
const display = (el,value) => { if (el.type === 'checkbox') el.checked = value; else el.value = value }

// Readability hint for the actual backgrounds used by the CLI. Never overrides brand colors.
function lowContrast(a,b) {
  const luminance = hex => {
    const [r,g,b] = hex.slice(1).match(/../g).map(pair => {
      const n = parseInt(pair,16)/255
      return n <= .04045 ? n/12.92 : ((n+.055)/1.055)**2.4
    })
    return .2126*r + .7152*g + .0722*b
  }
  const x = luminance(a), y = luminance(b)
  return (Math.max(x,y)+.05)/(Math.min(x,y)+.05) < 3
}

export function setupBrands({library,active,apply,save,download,publish,present=panel=>panel.showModal()}) {
  library.brands ??= []
  const modal = $('brands')
  const logo = $('logo-art'), mark = $('mark-art')
  const still = new Image()
  still.src = '/frame-1.png'
  let kit, selected, view, busy = false, dirty = false
  const source = () => active().brand
  const discard = () => !busy && (!dirty || confirm('Discard your unsaved brand changes?'))

  const proofBox=$('proof').parentElement
  function zoomProof(on){
    proofBox.classList.toggle('inspect-card',on)
    $('proof-zoom').setAttribute('aria-pressed',String(on))
    $('proof-zoom').textContent=on?'Fit card':'Enlarge card'
    proofBox.scrollLeft=(proofBox.scrollWidth-proofBox.clientWidth)/2
    proofBox.scrollTop=0
  }
  $('proof-zoom').onclick=()=>{
    zoomProof(!proofBox.classList.contains('inspect-card'))
    proofBox.focus({preventScroll:true})
  }
  function preview(mode = view) {
    if (!kit || !modal.open) return
    view = mode
    for (const tab of modal.querySelectorAll('[data-view]'))
      tab.setAttribute('aria-pressed',String(tab.dataset.view === view))
    $('opening').hidden = !kit.intro
    $('ending').hidden = !kit.ending
    const ctx = $('proof').getContext('2d')
    const {ink,accent,background,highlight} = kit
    const {title,subtitle,outro} = profile(kit,active().name).presentation
    const tip = $('contrast-tip')
    const frame = view === 'frame'
    const paper = frame ? background : '#ffffff'
    const visible = frame ? kit.embedded : view === 'intro' ? title : outro
    const weak = []
    if (visible && [paper,ink,accent].every(color => /^#[a-f0-9]{6}$/i.test(color))) {
      if (view !== 'outro' && lowContrast(ink,paper)) weak.push('Text')
      if (lowContrast(accent,paper)) weak.push('Accent')
    }
    tip.hidden = !weak.length
    tip.textContent = weak.length ? 'Low contrast on this ' + (frame ? 'frame' : 'white card') +
      '. Check the ' + weak.join(' and ') + ' color before recording.' : ''
    const text = (value,x,y,size,max,color,align='left',weight=700) => {
      ctx.fillStyle = color
      ctx.font = weight+' '+size+'px '+kit.font
      const width = ctx.measureText(value).width
      if (width > max) ctx.font = weight+' '+size*max/width+'px '+kit.font
      ctx.textAlign = align
      ctx.textBaseline = 'middle'
      ctx.fillText(value,x,y)
    }
    function art(img,x,y,w,h,center = false) {
      if (!img.complete || !img.naturalWidth || !img.hasAttribute('src')) return
      const scale = Math.min(w/img.naturalWidth,h/img.naturalHeight)
      const width = img.naturalWidth*scale, height = img.naturalHeight*scale
      ctx.drawImage(img,x-(center?width/2:0),y-height/2,width,height)
    }
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0,0,1440,810)
    if ((view === 'intro' && !title) || (view === 'outro' && !outro)) {
      text(view === 'intro' ? 'Intro is off' : 'Outro is off',720,405,52,1260,'#686971','center')
    } else if (view === 'intro') {
      if (title === kit.name) art(logo,122,397,662,111)
      else {
        art(logo,122,130,199,68)
        text(title,122,397,106,677,ink,'left',800)
      }
      if (subtitle) text(subtitle,122,502,36,677,accent)
      ctx.strokeStyle = accent
      ctx.lineWidth = 7
      ctx.lineCap = 'round'
      for (const sign of [-1,1]) {
        const x = 1102+sign*229, y = 405+sign*260
        ctx.beginPath()
        ctx.moveTo(x-sign*60,y)
        ctx.arcTo(x,y,x,y-sign*60,24)
        ctx.lineTo(x,y-sign*60)
        ctx.stroke()
      }
      art(mark,1102,405,383,425,true)
    } else if (view === 'outro') {
      art(logo,720,381,585,187,true)
      text(outro,720,522,37,1224,accent,'center')
    } else {
      const scale = kit.embedded ? (kit.captions ? .825 : .875) : 1
      const left = 720*(1-scale), top = kit.embedded ? 66 : 0
      ctx.fillStyle = background
      ctx.fillRect(0,0,1440,810)
      if (kit.embedded) {
        art(logo,left,33,180,36)
        text(active().scenes[0].name,1440-left-105,33,21,680,ink,'right')
        text('01  /  '+String(active().scenes.length).padStart(2,'0'),1440-left,33,19,130,accent,'right')
      }
      ctx.save()
      ctx.beginPath()
      ctx.roundRect(left,top,1440*scale,810*scale,kit.embedded?11:0)
      ctx.clip()
      if (still.naturalWidth) ctx.drawImage(still,left,top,1440*scale,810*scale)
      if (kit.highlights) {
        ctx.strokeStyle = highlight
        ctx.lineWidth = 6
        ctx.beginPath()
        ctx.arc(left+1220*scale,top+205*scale,38,0,2*Math.PI)
        ctx.stroke()
      }
      ctx.restore()
      const line = active().scenes[0].line
      if (kit.captions && line) {
        if (!kit.embedded) {
          ctx.fillStyle = '#141519e6'
          ctx.fillRect(150,720,1140,60)
        }
        text(line,720,kit.embedded?772:750,26,1100,kit.embedded?ink:'#ffffff','center')
      }
    }
    $('proof-caption').textContent = view === 'frame' ? 'Layout preview with sample footage' :
      'Layout preview  ·  ' + (view === 'intro' ? 'Opening card' : 'Closing card')
  }
  for (const img of [mark,logo,still]) img.onload = () => preview()
  for (const tab of modal.querySelectorAll('[data-view]')) tab.onclick = () => preview(tab.dataset.view)
  function change(mode) {
    dirty = true
    status('Unsaved changes')
    preview(mode)
  }
  for (const key of defaults) {
    const label = document.createElement('label')
    label.innerHTML = `<input id="kit-${key}" type="checkbox">${labels[key]}`
    $('preset').append(label)
  }
  for (const key of inputs) {
    const el = $('kit-'+key)
    el.oninput = () => {
      kit[key] = read(el)
      change(['title','subtitle','intro'].includes(key) ? 'intro' :
        ['ending','outro'].includes(key) ? 'outro' : defaults.includes(key) ? 'frame' : view)
    }
  }
  for (const key of colors) {
    const cell = document.createElement('div')
    cell.innerHTML = `<label for="hex-${key}">${labels[key]}</label>
      <div><input aria-label="${labels[key]} color" type="color" id="color-${key}">
      <input aria-label="${labels[key]} hex" id="hex-${key}" maxlength="7" spellcheck="false"></div>`
    $('palette').append(cell)
    const picker = $('color-'+key), hex = $('hex-'+key)
    picker.oninput = () => { hex.value = picker.value; hex.oninput() }
    hex.oninput = () => {
      kit[key] = hex.value
      hex.setAttribute('aria-invalid',String(!/^#[a-f0-9]{6}$/i.test(hex.value)))
      if (hex.getAttribute('aria-invalid') === 'false') picker.value = kit[key]
      change(['background','highlight'].includes(key) ? 'frame' : view)
    }
  }
  function artwork() {
    for (const [img,src] of [[logo,kit.logo],[mark,kit.mark || kit.logo]]) {
      if (src) img.src = src
      else img.removeAttribute('src')
    }
    $('clear-mark').disabled = !kit.mark
  }
  for (const key of ['logo','mark']) {
    $('pick-'+key).onclick = () => $(key+'-file').click()
    $(key+'-file').onchange = async event => {
      const file = event.target.files[0]
      event.target.value = ''
      if (!file) return
      await task(async () => {
        kit[key] = await png(file)
        artwork()
        change('intro')
      })
    }
  }
  $('clear-mark').onclick = () => { kit.mark = ''; artwork(); change('intro') }

  const filter=$('kit-filter')
  function filterBrands(){
    const search=filter.value.trim().toLocaleLowerCase()
    let count=0
    for(const item of $('kits').children){
      item.hidden=!item.querySelector('span:nth-child(2)').textContent.toLocaleLowerCase().includes(search)
      if(!item.hidden)count++
    }
    $('kit-count').textContent=count?'Showing '+count+' of '+$('kits').childElementCount:'No matches. Clear the search to see all brands.'
  }
  filter.oninput=filterBrands
  filter.onkeydown=event=>{
    if(event.key!=='Escape'||!filter.value)return
    event.preventDefault()
    event.stopPropagation()
    filter.value=''
    filterBrands()
  }
  function shelf() {
    const values = [{name:'ItsaDemo!',id:'builtin'}, ...library.brands]
    if (source() && !values.some(v => v.id === source().id)) values.push({...source(),pinned:true})
    $('kits').replaceChildren(...values.map(ref => {
      const item = document.createElement('button')
      const swatch = document.createElement('span')
      swatch.style.backgroundColor = ref.accent || '#d92d32'
      const label = document.createElement('span')
      label.textContent = ref.name
      const detail = document.createElement('small')
      detail.textContent = ref.id === 'builtin' ? 'Template' : ref.pinned ? 'Project snapshot' :
        ref.id === source()?.id ? 'On this project' : 'Saved brand'
      item.append(swatch,label,detail)
      item.setAttribute('aria-pressed',String(selected === ref.id))
      item.onclick = () => { if (discard()) load(ref) }
      return item
    }))
    filter.value=''
    filterBrands()
    $('delete-brand').hidden = !library.brands.some(ref => ref.id === selected)
  }
  function displayKit(data,id) {
    kit = data
    selected = id
    dirty = false
    status('')
    for (const key of inputs) display($('kit-'+key),kit[key])
    for (const key of colors) {
      $('color-'+key).value = $('hex-'+key).value = kit[key]
      $('hex-'+key).setAttribute('aria-invalid','false')
    }
    artwork()
    shelf()
    preview(kit.intro ? 'intro' : 'frame')
    document.fonts.ready.then(() => preview())
  }
  async function task(job) {
    if (busy) return
    busy = true
    modal.querySelector('.brand-layout').inert = true
    try { await job() }
    catch (err) { status(err.message) }
    finally { busy = false; modal.querySelector('.brand-layout').inert = false }
  }
  function load(ref) {
    return task(async () => {
      const data = !ref || ref.id === 'builtin' ? await builtin() : await loadKit(ref)
      displayKit(data,ref?.id || 'builtin')
    })
  }
  function startBrand() {
    displayKit({...starter,name:'',subtitle:'',outro:'',ending:false},null)
    change('intro')
    $('kit-name').focus()
  }
  $('new-brand').onclick = () => { if (discard()) startBrand() }

  function replaceList(next) {
    const old = library.brands
    library.brands = next
    if (save()) return
    library.brands = old
    throw Error('Storage changed or is full. Export your brand before reloading.')
  }
  async function commit() {
    const ref = await storeKit(kit)
    if (publish) {
      status('Saving to workspace…')
      await publish(selected,await loadKit(ref))
    } else {
      const list = library.brands.filter(v => v.id !== selected && v.id !== ref.id)
      replaceList([...list,{...ref,accent:kit.accent}])
    }
    selected = ref.id
    kit.name = ref.name
    $('kit-name').value = ref.name
    dirty = false
    shelf()
    return ref
  }
  $('save-brand').onclick = () => task(async () => {
    await commit()
    status('Saved to library')
  })
  $('duplicate-brand').onclick = () => {
    displayKit({...kit,name:(kit.name.trim() || 'Brand').slice(0,57)+' copy'},null)
    change()
    $('kit-name').select()
  }
  $('apply-brand').onclick = () => task(async () => {
    const ref = await commit()
    await apply(ref,Object.fromEntries(defaults.map(k => [k,kit[k]])))
    modal.close()
  })
  $('delete-brand').onclick = () => {
    if (!discard() || !confirm('Remove this brand from the library? Saved projects keep their own copies.')) return
    if (publish) return task(async()=>{
      await publish(selected)
      displayKit(await builtin(),'builtin')
    })
    try {
      replaceList(library.brands.filter(v => v.id !== selected))
      load()
    } catch (err) { status(err.message) }
  }
  $('export-brand').onclick = () => task(async () => {
    validate(kit)
    download('brand.itsademo.json',JSON.stringify(kit,null,2)+'\n')
    status('Brand file exported')
  })
  $('import-brand').onclick = () => { if (discard()) $('kit-file').click() }
  $('kit-file').onchange = async event => {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    await task(async () => {
      if (file.size > 9_000_000) throw Error('Choose a brand file under 9 MB.')
      const data = JSON.parse(await file.text())
      const ref = await storeKit(data)
      displayKit(await loadKit(ref),null)
      change()
    })
  }
  modal.querySelector('.close').onclick = () => { if (discard()) modal.close() }
  modal.oncancel = e => { if (!discard()) e.preventDefault() }
  modal.onclose = () => {
    zoomProof(false)
    if (location.hash === '#brands') history.replaceState(null,'',location.pathname)
  }
  return ({create=false}={}) => {
    if (modal.open) return
    document.querySelector('#screen video')?.pause()
    present(modal)
    if (create) startBrand()
    else load(source() || library.brands[0])
  }
}
