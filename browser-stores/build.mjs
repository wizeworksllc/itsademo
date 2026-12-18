// Build both store uploads from one reviewed allowlist. Leave local development
// and the separately distributed developer ZIP untouched.
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {Script} from 'node:vm'
import assert from 'node:assert/strict'
import {createCanvas,loadImage} from '@napi-rs/canvas'
import {zip} from '../web/public/brand-kit.mjs'

export const manifest=JSON.parse(await readFile('extension/manifest.json','utf8'))
export const out='browser-stores/out/'+manifest.version
export const names=['chrome','edge']
export const filename=browser=>'ItsaDemo-'+browser+'-'+manifest.version+'.zip'
export const hash=data=>createHash('sha256').update(data).digest('hex')
export const entries=[]
const host='https://studio.itsademo.app'
const dev='http://127.0.0.1:4175'
assert.equal(manifest.manifest_version,3)
assert.match(manifest.version,/^\d+\.\d+\.\d+$/)
assert.ok(manifest.description.length<=132&&manifest.name.length<=75)
assert.deepEqual(manifest.permissions,['activeTab','scripting','storage','tabCapture','alarms'])
assert.deepEqual(manifest.content_scripts,[{matches:[host+'/workspace','http://127.0.0.1/workspace'],js:['playback.js','studio.js'],run_at:'document_start'}])
for(const key of ['update_url','key','host_permissions','externally_connectable','optional_host_permissions','optional_permissions'])assert.ok(!(key in manifest),key)
manifest.content_scripts[0].matches=[host+'/workspace']
entries.push(['manifest.json',Buffer.from(JSON.stringify(manifest,null,2)+'\n')])
for(const file of ['capture.js','devices.js','movie.js','playback.js','popup.js','review.js','studio.js','upload.js','worker.js','popup.html','popup.css','review.html','review.css']){
 let code=(await readFile('extension/'+file,'utf8')).replaceAll('\r\n','\n')
 if(['worker.js','studio.js'].includes(file)){
  assert.ok(code.includes("const recorderBuild='"+manifest.version+"'"),file)
  assert.ok(code.includes("['"+host+"','"+dev+"']"),file)
  code=code.replace(",'"+dev+"'","")
 }
 assert.ok(!code.includes(dev),file)
 assert.doesNotMatch(code,/\beval\s*\(|\b(?:new\s+)?Function\s*\(|\bimport\s*\(|<script[^>]+src=["']https?:|importScripts\s*\(\s*["']https?:/i)
 if(file.endsWith('.js'))new Script(code,{filename:file})
 entries.push([file,Buffer.from(code)])
}
for(const file of ['16.png','32.png','48.png','128.png','watermark.png']){
 const data=await readFile('extension/'+file)
 const image=await loadImage(data)
 if(file!=='watermark.png')assert.equal(image.width+'x'+image.height,parseInt(file)+'x'+parseInt(file))
 entries.push([file,data])
}
await mkdir(out,{recursive:true})
const bytes=Buffer.from(await zip(entries).arrayBuffer())
for(const browser of names)await writeFile(out+'/'+filename(browser),bytes)
const logo=await loadImage('images/favicon-512.png')
const edge=createCanvas(300,300)
edge.getContext('2d').drawImage(logo,0,0,300,300)
await writeFile(out+'/edge-logo.png',edge.toBuffer('image/png'))
await writeFile(out+'/chrome-icon.png',await readFile('extension/128.png'))
await writeFile(out+'/SHA256SUMS',names.map(name=>hash(bytes)+'  '+filename(name)+'\n').join(''))
console.log(out,entries.length+' files in each package',hash(bytes))
