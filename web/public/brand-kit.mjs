import { fingerprint } from './evidence.mjs'
import { readDraft, toScenario } from './model.mjs'

export const colors = ['accent','ink','background','highlight']
export const defaults = ['embedded','zoom','highlights','captions']
export const starter = {
  name:'ItsaDemo!', font:'Montserrat', accent:'#d92d32', ink:'#202124',
  background:'#f7f7f7', highlight:'#d92d32', transition:'fade',
  intro:true, title:'', subtitle:'Your app. On cue.', ending:true, outro:'itsademo.app',
  embedded:true, zoom:true, highlights:true, captions:false, logo:'', mark:''
}
const encode = value => JSON.stringify(value,null,2) + '\n'
const utf8 = new TextEncoder()
const prefix = 'data:image/png;base64,'
const limit = 3 * 1024 * 1024
const pngBytes = src => Uint8Array.from(atob(src.slice(prefix.length)),c => c.charCodeAt(0))

export async function png(file) {
  if (!file || file.size > limit) throw Error('Choose a PNG up to 3 MB.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (![137,80,78,71,13,10,26,10].every((b,i) => b === bytes[i]) || bytes.length < 33)
    throw Error('Choose a valid PNG image.')
  const head = new DataView(bytes.buffer)
  if (head.getUint32(16) * head.getUint32(20) > 16000000 ||
      Math.max(head.getUint32(16),head.getUint32(20)) > 8192)
    throw Error('Choose an image under 16 megapixels and 8192 pixels per side.')
  const image = new Image()
  const url = URL.createObjectURL(file)
  try { image.src = url; await image.decode() }
  catch { throw Error('This PNG could not be decoded.') }
  finally { URL.revokeObjectURL(url) }
  let binary = ''
  for (let i=0;i<bytes.length;i+=16384) binary += String.fromCharCode(...bytes.subarray(i,i+16384))
  return prefix + btoa(binary)
}

export async function builtin() {
  const assets = await Promise.all(['/logo.png','/mark.png'].map(async path =>
    png(await (await fetch(path)).blob())))
  return {...starter, logo:assets[0], mark:assets[1]}
}

export function validate(kit) {
  if (!kit || Object.keys(kit).length !== Object.keys(starter).length ||
      Object.keys(starter).some(k => typeof kit[k] !== typeof starter[k]))
    throw Error('Select a Workspace brand file.')
  if (!kit.name.trim() || kit.name.length > 64) throw Error('Enter a brand name of 1 to 64 characters.')
  if (!['Inter','Montserrat'].includes(kit.font) || !['cut','wipe','fade'].includes(kit.transition))
    throw Error('Choose a supported font and transition.')
  if (colors.some(k => !/^#[\da-f]{6}$/i.test(kit[k]))) throw Error('Use six hex digits for each color.')
  if (['title','subtitle','outro'].some(k => kit[k].length > 70)) throw Error('Limit each card line to 70 characters.')
  if (kit.ending && !kit.outro.trim()) throw Error('Enter the closing line or disable the outro.')
  if (!kit.logo) throw Error('Choose a PNG logo first.')
  for (const src of [kit.logo,kit.mark]) {
    if (src && (!src.startsWith(prefix) || src.length > limit*4/3 + prefix.length))
      throw Error('Choose a PNG up to 3 MB.')
  }
}

let db,workspaceSnapshot
// The workspace host uses its authenticated store. Never persist its private
// artwork in the standalone library or fall back to another account's kit.
export function useWorkspaceBrands(read) {
  let recent
  workspaceSnapshot=async(id,data)=>{
    if (data) recent={id,data:structuredClone(data)}
    if (recent?.id===id) return structuredClone(recent.data)
    return read(id)
  }
}
function database() {
  return db ??= new Promise((resolve,reject) => {
    const request = indexedDB.open('itsademo.brands',1)
    request.onupgradeneeded = () => request.result.createObjectStore('snapshots')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(Error('Browser storage for brand artwork is unavailable.'))
  })
}
async function snapshot(key, data) {
  if (workspaceSnapshot) return workspaceSnapshot(key,data)
  const tx = (await database()).transaction('snapshots',data ? 'readwrite':'readonly')
  const store = tx.objectStore('snapshots')
  const request = data ? store.put(data,key) : store.get(key)
  return new Promise((resolve,reject) => {
    tx.oncomplete = () => resolve(request.result)
    tx.onabort = () => reject(Error('Could not access the saved brand. Check browser storage.'))
  })
}
export async function storeKit(input) {
  validate(input)
  const kit = Object.fromEntries(Object.keys(starter).map(key => [key,input[key]]))
  kit.name = kit.name.trim()
  for (const key of ['logo','mark']) {
    if (kit[key]) kit[key] = await png(new Blob([pngBytes(kit[key])],{type:'image/png'}))
  }
  const id = await fingerprint(utf8.encode(JSON.stringify(kit)))
  await snapshot(id,kit)
  return {name:kit.name,id}
}
export async function loadKit(ref) {
  const kit = await snapshot(ref.id)
  if (!kit || await fingerprint(utf8.encode(JSON.stringify(kit))) !== ref.id)
    throw Error('Brand artwork is missing. Reimport the branded project or select a brand again.')
  return kit
}
export async function portable(project) {
  const { brand, ...draft } = project
  readDraft(draft)
  return brand ? {format:'itsademo.project.v2',project:draft,brand:await loadKit(brand)} : draft
}
export async function importProject(input) {
  if (input?.format !== 'itsademo.project.v2') return readDraft(input)
  const project = readDraft(input.project)
  project.brand = await storeKit(input.brand)
  return project
}
export function profile(kit, projectName) {
  const {name,font,accent,ink,background,highlight,transition} = kit
  const presentation = { transition }
  if (kit.intro) {
    presentation.title = kit.title.trim() || projectName.trim().slice(0,70) || name
    if (kit.subtitle.trim()) presentation.subtitle = kit.subtitle.trim()
  }
  if (kit.ending) presentation.outro = kit.outro.trim()
  return {name,font,accent,ink,background,highlight,logo:'logo.png',
    ...(kit.mark ? {mark:'mark.png'} : {}),presentation}
}

// Small, uncompressed ZIP with fixed ASCII entry names. PNGs are already compressed.
export function zip(files) {
  const parts = [], index = []
  let offset = 0, indexSize = 0
  function header(...fields) {
    const bytes = new Uint8Array(fields.reduce((n,value) => n+(Array.isArray(value)?4:2),0))
    const view = new DataView(bytes.buffer)
    let i=0
    for (const value of fields) {
      if (Array.isArray(value)) { view.setUint32(i,value[0],true); i+=4 }
      else { view.setUint16(i,value,true); i+=2 }
    }
    return bytes
  }
  for (const [path,body] of files) {
    const name = utf8.encode(path)
    let crc = -1
    for (const b of body) {
      crc ^= b
      for (let bit=0;bit<8;bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0)
    }
    const fields = [20,0,0,0,33,[~crc],[body.length],[body.length],name.length,0]
    const local = header([0x04034b50],...fields)
    const central = header([0x02014b50],20,...fields,0,0,0,[0],[offset])
    parts.push(local,name,body)
    index.push(central,name)
    offset += local.length + name.length + body.length
    indexSize += central.length + name.length
  }
  const end = header([0x06054b50],0,0,files.length,files.length,[indexSize],[offset],0)
  return new Blob([...parts,...index,end],{type:'application/zip'})
}
export async function bundle(project) {
  const kit = await loadKit(project.brand)
  const script = toScenario(project)
  const folder = script.brand.slice(0,script.brand.lastIndexOf('/')+1)
  const files = [
    ['demo.json',utf8.encode(encode(script))],
    [script.brand,utf8.encode(encode(profile(kit,project.name)))],
    [folder+'logo.png',pngBytes(kit.logo)]
  ]
  if (kit.mark) files.push([folder+'mark.png',pngBytes(kit.mark)])
  return zip(files)
}
