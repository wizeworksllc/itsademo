import { loadImage } from '@napi-rs/canvas'
import { readFile } from 'node:fs/promises'
import { starter } from '../web/public/brand-kit.mjs'
import { row,transaction } from './database.mjs'
import { requireThat,sha } from './jobs.mjs'
import { artwork } from '../web/local-takes.mjs'

const digest=id=>typeof id==='string' && /^[a-f0-9]{64}$/.test(id)
async function template() {
  const kit={...starter}
  for (const key of ['logo','mark']) {
    const bytes=await readFile(new URL('../images/logo-'+(key==='logo'?'full':'mark')+'.png',import.meta.url))
    kit[key]='data:image/png;base64,'+bytes.toString('base64')
  }
  return artwork(kit)
}
export function brandService(db,media) {
  let builtin
  async function library(workspace,client=db) {
    return row(client,`SELECT brand_version AS version,coalesce((
      SELECT json_agg(json_build_object('id',id,'name',name,'accent',accent) ORDER BY ordinal)
      FROM brand_kits WHERE workspace=$1 AND listed),'[]') AS brands
      FROM workspaces WHERE id=$1`,workspace)
  }
  async function lookup(workspace,id,client=db) {
    requireThat(digest(id))
    const ref=await row(client,'SELECT workspace,id,name,backend,bytes FROM brand_kits WHERE workspace=$1 AND id=$2',workspace,id)
    // Timelines made before a project chose a brand can pin the public template.
    if (!ref) {
      builtin??=await template()
      if (id===builtin.id) return {builtin:true,name:builtin.kit.name,id}
    }
    requireThat(ref,404,'Brand unavailable in this workspace.')
    requireThat(ref.backend===media.id,503,'This brand uses a different storage location.')
    return ref
  }
  async function read(ref) {
    if (ref.builtin) return builtin.kit
    const bytes=await media.get(ref,'brand',ref.bytes)
    requireThat(bytes.length===ref.bytes && sha(bytes)===ref.id,503,'Brand artwork failed verification.')
    return JSON.parse(bytes)
  }
  async function store(workspace,input) {
    let parsed
    try {
      parsed=artwork(input)
      if (parsed.kit.name!==parsed.kit.name.trim()) throw Error()
      for (const [file,bytes] of parsed.images) {
        if (bytes.toString('ascii',12,16)!=='IHDR' ||
            parsed.kit[file.split('.')[0]]!=='data:image/png;base64,'+bytes.toString('base64')) throw Error()
        const image=await loadImage(bytes)
        if (image.width!==bytes.readUInt32BE(16) || image.height!==bytes.readUInt32BE(20)) throw Error()
      }
    } catch {requireThat(false,422,'Check the brand settings and choose valid PNG artwork.')}
    const {kit,id}=parsed
    const data=Buffer.from(JSON.stringify(kit))
    const ref={workspace,id,bytes:data.length}
    requireThat(ref.bytes<=9_000_000,413)
    await media.put(ref,'brand',data)
    await read(ref)
    await db.query(`INSERT INTO brand_kits(workspace,id,name,accent,backend,bytes)
      VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`,[workspace,id,kit.name,kit.accent,media.id,ref.bytes])
    await lookup(workspace,id)
    return {name:kit.name,id}
  }
  async function change(workspace,{version,previous,kit},remove) {
    requireThat(Number.isInteger(version) && version>=0 && version<=2147483647 &&
      (digest(previous) || (!remove && previous==null)))
    const conflict='The brand library changed. Export your edits, then reopen Brands.'
    requireThat((await library(workspace)).version===version,409,conflict)
    const next=remove?null:await store(workspace,kit)
    return transaction(db,async client=>{
      requireThat(await row(client,`UPDATE workspaces SET brand_version=brand_version+1
        WHERE id=$1 AND brand_version=$2 RETURNING id`,workspace,version),409,conflict)
      if (previous) await client.query('UPDATE brand_kits SET listed=false WHERE workspace=$1 AND id=$2',[workspace,previous])
      if (next) await client.query('UPDATE brand_kits SET listed=true WHERE workspace=$1 AND id=$2',[workspace,next.id])
      return library(workspace,client)
    })
  }
  return {library,change,store,
    lookup,
    get:async(workspace,id)=>read(await lookup(workspace,id)),
    async verify(workspace,brand,client=db) {
      const ref=await lookup(workspace,brand.id,client)
      requireThat(ref.name===brand.name,422,'The brand name does not match its snapshot.')
    }
  }
}
