import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdir,mkdtemp,readFile,writeFile,readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { start } from '../server.mjs'
import { describeOutput } from '../../src/evidence.js'
import { sample } from '../public/model.mjs'
import { probe } from '../local-masks.mjs'
import { chapterList } from '../local-assembly.mjs'

const key=()=>randomBytes(32).toString('hex')
const dir=id=>join('web/.local/takes',id)
const take=key()
await mkdir(dir(take),{recursive:true})
const folder=await mkdtemp('web/.local/audio-')
const ff=(...args)=>execFileSync(process.env.ITSADEMO_FFMPEG || 'ffmpeg',['-v','error',...args],{windowsHide:true,maxBuffer:5000000})
const file=join(dir(take),'movie.mp4')
const tone=(hz,d)=>'sine=frequency='+hz+':sample_rate=48000:duration='+d
ff('-i','web/public/showcase.mp4','-f','lavfi','-i',tone(440,4),'-map','0:v','-map','1:a','-t','4','-vf','scale=640:360','-r','30','-c:v','libx264','-c:a','aac',file)
const output=await describeOutput(file,4),at=Date.now(),finishedAt=new Date(at).toISOString()
const draft=sample('https://studio.invalid')
await writeFile(join(dir(take),'report.json'),JSON.stringify({kind:'supervised',origin:'https://studio.invalid',events:[],status:'complete',finishedAt,output}))
await writeFile(join(dir(take),'status.json'),JSON.stringify({phase:'complete',mode:'supervise',movie:true,report:true}))
const run={take,at,manual:true,video:output.sha256,status:'complete',seconds:4}
const clips=[{take,sha256:output.sha256,finishedAt,title:'First chapter',first:0,last:59,mute:false},
  {take,sha256:output.sha256,finishedAt,title:'Second chapter',first:60,last:119,mute:true}]
const voice=join(folder,'private-voice.wav'),music=join(folder,'private-music.mp3'),other=join(folder,'test.m4a')
ff('-f','lavfi','-i',tone(880,2.5),voice)
ff('-f','lavfi','-i',tone(220,1),music)
ff('-f','lavfi','-i',tone(330,1),other)
const server=start(0)
await once(server,'listening')
const origin='http://127.0.0.1:'+server.address().port
const send=(id,action,data,from=origin)=>fetch(origin+'/studio-api/'+id+'/'+action,{method:'POST',headers:{
  'X-Itsademo':'studio',origin:from,'Content-Type':action==='audio-import'?'application/octet-stream':'application/json'},
  body:action==='audio-import'?data:JSON.stringify(data||{})})
async function upload(path) {
  const id=key(),response=await send(id,'audio-import',await readFile(path))
  const report=await response.json()
  assert.equal(response.status,201,JSON.stringify(report))
  assert.equal(report.peaks.length,256)
  assert.deepEqual((await readdir(dir(id))).sort(),['report.json','status.json','track.pcm'])
  assert.equal((await send(id,'movie')).status,404)
  return {id,sha256:report.sha256,samples:report.samples,volume:100,fadeIn:0,fadeOut:0,start:0,loop:false}
}
const decode=path=>ff('-i',path,'-map','0:a:0','-ac','1','-ar','48000','-f','s16le','pipe:1')
function level(data,time,hz) {
  let sin=0,cos=0
  for(let i=0;i<4800;i++) {
    const value=data.readInt16LE((Math.round(time*48000)+i)*2)
    const phase=2*Math.PI*hz*i/48000
    sin+=value*Math.sin(phase)
    cos+=value*Math.cos(phase)
  }
  return Math.hypot(sin,cos)/2400
}
let browser
try {
  assert.equal((await send(key(),'audio-import',Buffer.alloc(100),'https://wrong.invalid')).status,403)
  assert.equal((await send(key(),'audio-import',Buffer.alloc(100))).status,422)
  await upload(other)
  const mix={original:50,voice:{...await upload(voice),start:15,fadeIn:15,fadeOut:15},
    music:{...await upload(music),volume:25,loop:true,fadeOut:15}}
  assert.equal((await send(key(),'preview',{clips,mix:{...mix,original:-1}})).status,400)
  assert.equal((await send(key(),'preview',{clips,mix:{...mix,voice:{...mix.voice,id:'../wrong'}}})).status,400)
  const render=async (plan,name,sequence=clips)=>{
    const response=await send(key(),'preview',{clips:sequence,mix:plan})
    if (!response.ok) throw Error(await response.text())
    const path=join(folder,name+'.mp4')
    await writeFile(path,Buffer.from(await response.arrayBuffer()))
    return path
  }
  const path=await render(mix,'preview')
  const audio=decode(path)
  const band=(t,hz)=>level(audio,t,hz)
  assert.equal((await probe(path)).frames,120)
  assert.deepEqual((await chapterList(path)).map(c=>c.frame),[0,60])
  assert.ok(band(.1,880)<50 && band(1.1,880)>2000 && band(3.1,880)<50)
  assert.ok(band(.55,880)<band(1.1,880)*.4 && band(2.85,880)<band(1.1,880)*.4)
  assert.ok(band(.2,440)>1000 && band(2.15,440)<50)
  assert.ok(band(3.2,220)>400 && band(3.85,220)<band(3.2,220)*.4)
  const held=await render(mix,'freeze',[{...clips[0],speed:2,freezes:[{frame:29,frames:45}]},clips[1]])
  const pcm=decode(held)
  assert.deepEqual((await chapterList(held)).map(c=>c.frame),[0,75])
  assert.ok(level(pcm,.2,440)>1000 && level(pcm,1.2,440)<50 && level(pcm,2.2,440)>1000)
  assert.ok(level(pcm,1.2,880)>2000 && level(pcm,1.2,220)>400)
  console.log('The freeze silences only the recording while voice and music continue at their original pitch')
  const single=await render({original:0,voice:mix.voice},'voice')
  assert.ok(level(decode(single),1.1,880)>2000)
  assert.equal((await probe(await render({original:0},'silent'))).audio,false)
  assert.equal((await send(key(),'preview',{clips,mix:{...mix,music:{...mix.music,sha256:key()}}})).status,422)
  console.log('Local WAV, MP3 and M4A import, timing, gain, fades, looping, mute, integrity and chapter offsets passed')
  browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
  const page=await browser.newPage({viewport:{width:1360,height:960}})
  page.setDefaultTimeout(12000)
  const errors=[]
  page.on('pageerror',err=>{console.error(err.message);errors.push(err.message)})
  const click=s=>page.locator(s).click()
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('itsademo.studio.v1')).entries[0])
  const set=async (s,value)=>{
    await page.fill(s,String(value))
    await page.press(s,'Tab')
  }
  const range=async (s,value)=>page.locator(s).evaluate((el,v)=>{
    el.value=v
    el.dispatchEvent(new Event('input'))
    el.dispatchEvent(new Event('change'))
  },value)
  const data={active:0,projects:[draft],entries:[{assembly:clips,versions:[{at,draft,runs:[run]}]}]}
  await page.goto(origin+'/studio')
  await page.evaluate(d=>localStorage.setItem('itsademo.studio.v1',JSON.stringify(d)),data)
  await page.reload()
  await click('#assemble')
  await page.waitForSelector('#cut-render:enabled')
  await click('#mix-tab')
  await page.setInputFiles('#mix-voice-file',voice)
  await page.waitForSelector('#mix-voice-options:visible')
  await page.setInputFiles('#mix-music-file',music)
  await page.waitForSelector('#mix-music-options:visible')
  assert.ok(await page.isChecked('#mix-loop'))
  await range('#mix-original',50)
  await range('#mix-music-volume',25)
  await set('#mix-voice-fadeIn',.5)
  await set('#mix-voice-fadeOut',.5)
  await set('#mix-music-fadeIn',0)
  await set('#mix-music-fadeOut',.5)
  await set('#cut-frame',15)
  await click('#mix-voice-here')
  const initial=(await saved()).mix
  assert.equal(initial.voice.start,15)
  assert.equal(initial.original,50)
  assert.equal(initial.music.volume,25)
  await click('#mix-voice-remove')
  assert.equal((await saved()).mix.voice,undefined)
  await click('#cut-undo')
  assert.deepEqual((await saved()).mix,initial)
  await click('#cut-redo')
  assert.equal(await page.locator('.mix-lane').count(),1)
  await click('#cut-undo')
  await page.reload()
  await click('#assemble')
  await page.waitForSelector('#cut-render:enabled')
  await click('.mix-lane.voice')
  await page.waitForSelector('#mix-panel:visible')
  assert.equal(await page.inputValue('#mix-voice-start'),'0.5')
  await page.waitForFunction(()=>document.querySelectorAll('.seq-item canvas[data-loaded=yes]').length===2)
  await page.locator('#assembly').evaluate(el=>el.scrollTop=0)
  await page.screenshot({path:join(folder,'audio.png')})
  await page.setViewportSize({width:390,height:844})
  assert.ok(await page.locator('#assembly').evaluate(d=>d.scrollWidth<=d.clientWidth))
  await page.locator('.cut-side').screenshot({path:join(folder,'mobile.png')})
  await page.setViewportSize({width:1360,height:960})
  await click('#seq-play')
  await page.waitForFunction(()=>!document.querySelector('#seq-movie').paused)
  await page.press('#seq-ruler','End')
  await click('#mix-loop')
  assert.ok(await page.isHidden('#seq-movie'))
  await page.waitForSelector('#cut-render:enabled')
  assert.equal(await page.inputValue('#cut-frame'),'119')
  await click('#cut-undo')
  assert.deepEqual((await saved()).mix,initial)
  await click('#cut-render')
  await page.waitForSelector('#inspect-run:visible,#capture-alert:visible',{timeout:30000})
  assert.equal(await page.textContent('#capture-label'),'Assembly saved',await page.innerText('#capture'))
  const assembly=(await saved()).versions[0].runs.at(-1)
  assert.deepEqual(assembly.mix,initial)
  const report=JSON.parse(await readFile(join(dir(assembly.take),'report.json'),'utf8'))
  assert.equal(report.mix.voice.start,15)
  assert.ok(!JSON.stringify(report).includes(initial.voice.id) && !JSON.stringify(report).includes('peaks'))
  const exported=decode(join(dir(assembly.take),'movie.mp4'))
  assert.ok(exported.equals(audio),'Export audio differs from preview')
  await click('#inspect-run')
  await page.waitForSelector('#approve:enabled')
  assert.match(await page.textContent('#summary'),/Voiceover \+ Music/)
  await click('#review .close')
  await click('#assemble')
  await click('#mix-tab')
  await click('#mix-music-remove')
  await click('#assembly .close')
  await click('#versions')
  page.once('dialog',d=>d.accept())
  await click('.edit-assembly')
  await page.waitForSelector('#cut-render:enabled')
  assert.deepEqual((await saved()).mix,initial)
  assert.deepEqual(errors,[])
  console.log('Audio mixer, waveform lanes, mobile, undo, history restore and matching preview/export PCM passed',folder)
} finally {
  await browser?.close()
  server.close()
}
