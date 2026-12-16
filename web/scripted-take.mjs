import { createHash } from 'node:crypto'
import { readDraft,toScenario } from './public/model.mjs'
import { profile,starter,validate } from './public/brand-kit.mjs'

const json=value=>JSON.stringify(value,null,2)+'\n'

export function artwork(input) {
  validate(input)
  const kit = Object.fromEntries(Object.keys(starter).map(k=>[k,input[k]]))
  const id = createHash('sha256').update(JSON.stringify(kit)).digest('hex')
  const images=[]
  for (const item of ['logo','mark']) {
    if (!kit[item]) continue
    const bytes = Buffer.from(kit[item].slice('data:image/png;base64,'.length),'base64')
    if (bytes.length < 33 || bytes.subarray(0,8).toString('hex') !== '89504e470d0a1a0a')
      throw Error('Invalid PNG brand artwork.')
    const w = bytes.readUInt32BE(16), h = bytes.readUInt32BE(20)
    if (!w || !h || w*h > 16000000 || Math.max(w,h)>8192) throw Error('Invalid artwork size.')
    images.push([item+'.png',bytes])
  }
  return {kit,id,images}
}

export function prepareScript(input) {
  const branded = input?.format === 'itsademo.project.v2'
  const project = readDraft(branded ? input.project : input)
  const files = []
  if (branded) {
    const {kit,id,images} = artwork(input.brand)
    project.brand = {name:kit.name,id}
    const dir = 'brand-'+id
    files.push([dir+'/brand.json',json(profile(kit,project.name))])
    for (const [name,bytes] of images) files.push([dir+'/'+name,bytes])
  }
  const script = toScenario(project)
  files.push(['demo.json',json(script)])
  return {files,project}
}
