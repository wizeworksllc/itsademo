import { once } from 'node:events'
import { mkdtemp,readFile } from 'node:fs/promises'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { start } from '../server.mjs'
import { sample } from '../public/model.mjs'
import { defaultCaptions } from '../public/caption-plan.mjs'
import { followEdit } from '../public/follow-edits.mjs'
import { fixture,key,ff,dir } from './assembly-fixtures.mjs'

const cue=(start,end,text='Line')=>({start,end,text})
const clip={first:0,last:59}
const cut=(before,after,edit,cues,start=60)=>followEdit({before,after,edit,
  subtitles:{...defaultCaptions(),cues},mix:{voice:{start}},follow:{captions:true,voice:true}})
{
  const insert={type:'insert',index:1},trim={type:'trim',index:0},resize={type:'resize',index:0}
  const added=cut([clip,clip],[clip,clip,clip],insert,[cue(30,75),cue(75,90)])
  assert.deepEqual(added.subtitles.cues,[cue(30,60),cue(120,135),cue(135,150)])
  assert.equal(added.mix.voice.start,120)
  const moved=cut([clip,clip,clip],[clip,clip,clip],{type:'move',from:0,to:2},[cue(10,90),cue(90,150)],120)
  assert.deepEqual(moved.subtitles.cues,[cue(0,30),cue(30,90),cue(130,180)])
  assert.equal(moved.mix.voice.start,60)
  const held={...clip,freezes:[{frame:9,frames:30}]}
  const trimmed=cut([held],[{first:12,last:49}],trim,[cue(0,40),cue(40,70),cue(74,88)],22)
  assert.deepEqual(trimmed.subtitles.cues,[cue(0,28),cue(32,38)])
  assert.equal(trimmed.mix.voice.start,0)
  assert.match(trimmed.notice,/1 caption removed.*starts at the cut/)
  const longer=cut([{first:12,last:49}],[clip],trim,[cue(0,30),cue(38,48)],12)
  assert.deepEqual(longer.subtitles.cues,[cue(12,42),cue(60,70)])
  assert.equal(longer.mix.voice.start,24)
  const dense=[cue(0,1),cue(1,2),cue(2,3)]
  const short=cut([{first:0,last:3}],[{first:0,last:3,speed:4}],resize,dense)
  assert.deepEqual(short.subtitles.cues,dense)
  assert.match(short.notice,/stayed fixed/)
  const many=Array.from({length:500},(_,i)=>cue(i*7,i*7+7))
  assert.match(cut([clip,clip],[clip,clip,clip],insert,many).notice,/limit/)
  const limits=cut([clip,clip],[clip,clip,clip],insert,[cue(10799999,10800000)],2592000)
  assert.equal(limits.mix.voice.start,2592000)
  assert.match(limits.notice,/limit.*Voiceover stayed fixed/)
}
console.log('Intervals, duplicate takes, cuts through freezes, dense lines and editor limits passed')

const server=start(0)
await once(server,'listening')
const origin='http://127.0.0.1:'+server.address().port
let browser
try {
  const {clip,run}=await fixture(true),other=await fixture(false)
  const folder=await mkdtemp('web/.local/follow-')
  console.log(folder)
  async function audio(hz,start) {
    const id=key(),path=join(folder,hz+'.wav')
    ff('-f','lavfi','-i','sine=frequency='+hz+':sample_rate=48000:duration=0.4',path)
    const res=await fetch(origin+'/studio-api/'+id+'/audio-import',{method:'POST',headers:{
      origin,'Content-Type':'application/octet-stream','X-Itsademo':'studio'},body:await readFile(path)})
    assert.equal(res.status,201)
    const {sha256,samples,peaks}=await res.json()
    return {id,sha256,samples,peaks,start,volume:100,loop:false,fadeIn:0,fadeOut:0}
  }
  const mix={original:0,voice:await audio(880,60),music:await audio(220,15)}
  const subtitles={...defaultCaptions(),cues:[cue(0,30,'Start in the gallery.'),cue(30,60,'Choose New project.'),
    cue(60,90,'Enter the project name.'),cue(90,120,'Check your new project.')]}
  const draft=sample('https://studio.invalid')
  const assembly=[{...clip,first:0,last:59,title:'Gallery'},{...clip,first:60,last:119,title:'New project'}]
  const data={active:0,projects:[draft],entries:[{assembly,mix,subtitles,versions:[{at:run.at,draft,runs:[run,other.run]}]}]}
  browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
  const page=await browser.newPage({viewport:{width:1440,height:1080}})
  const errors=[]
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  page.setDefaultTimeout(10000)
  const click=s=>page.locator(s).click()
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('itsademo.studio.v1')).entries[0])
  const ready=()=>page.waitForSelector('#cut-render:enabled')
  const set=async(s,n)=>{await page.fill(s,String(n));await page.press(s,'Tab')}
  const undo=async()=>{await click('#cut-undo');await ready()}
  const speed=()=>page.selectOption('#seq-speed','2')
  async function check(times,voice,music=15) {
    const e=await saved()
    assert.deepEqual(e.subtitles.cues.map(c=>[c.start,c.end]),times)
    assert.deepEqual(e.mix,{...mix,voice:{...mix.voice,start:voice},music:{...mix.music,start:music}})
  }
  await page.goto(origin+'/studio')
  await page.evaluate(d=>localStorage.setItem('itsademo.studio.v1',JSON.stringify(d)),data)
  await page.reload()
  await click('#assemble')
  await ready()
  await speed()
  assert.deepEqual((await saved()).subtitles,subtitles)
  assert.deepEqual((await saved()).mix,mix)
  await undo()
  await click('#follow-captions')
  await click('#follow-voice')
  const baseline=await saved()
  await click('#cut-replace')
  await page.waitForSelector('#swap-apply:enabled')
  await page.selectOption('#swap-range','full')
  assert.ok(await page.isChecked('#swap-captions') && await page.isChecked('#swap-voice'))
  assert.ok(!await page.isChecked('#swap-music'))
  await page.uncheck('#swap-voice')
  await click('#swap-apply')
  await ready()
  await check([[0,60],[60,120],[120,150],[150,180]],60)
  await undo()
  assert.deepEqual(await saved(),baseline)
  await set('#cut-frame',30)
  await click('#seq-split')
  await ready()
  assert.deepEqual((await saved()).subtitles,subtitles)
  assert.deepEqual((await saved()).mix,mix)
  await undo()
  await set('#cut-frame',29)
  await click('#seq-freeze')
  await check([[0,90],[90,120],[120,150],[150,180]],120)
  await set('#seq-duration',1)
  await check([[0,60],[60,90],[90,120],[120,150]],90)
  await click('#seq-unfreeze')
  assert.deepEqual(await saved(),baseline)
  await set('#cut-first',30)
  await check([[0,30],[30,60],[60,90]],30)
  assert.match(await page.textContent('#follow-status'),/1 caption removed/)
  await undo()
  assert.deepEqual(await saved(),baseline)
  await click('[aria-label="Move chapter 2 up"]')
  await check([[0,30],[30,60],[60,90],[90,120]],0)
  assert.equal((await saved()).subtitles.cues[0].text,subtitles.cues[2].text)
  assert.equal(await page.inputValue('#cap-text'),subtitles.cues[0].text)
  await undo()
  await click('#cut-copy')
  await ready()
  await check([[0,30],[30,60],[120,150],[150,180]],120)
  await click('#cut-remove')
  await ready()
  assert.deepEqual(await saved(),baseline)
  await click('.cut-row:first-child button:first-child')
  await ready()
  await click('#cut-remove')
  await ready()
  await check([[0,30],[30,60]],0)
  assert.match(await page.textContent('#follow-status'),/2 captions removed/)
  await undo()
  assert.deepEqual(await saved(),baseline)
  await click('#follow-music')
  await click('[data-card="opening"]')
  await ready()
  await check([[72,102],[102,132],[132,162],[162,192]],132,87)
  await set('#cut-seconds',1)
  await check([[30,60],[60,90],[90,120],[120,150]],90,45)
  await undo()
  await undo()
  await click('#follow-music')
  await click('.cut-row:first-child button:first-child')
  await ready()
  await speed()
  await check([[0,15],[15,30],[30,60],[60,90]],30)
  const changed=await saved()
  await undo()
  assert.deepEqual(await saved(),baseline)
  await click('#cut-redo')
  await ready()
  assert.deepEqual(await saved(),changed)
  await page.reload()
  await click('#assemble')
  await ready()
  assert.ok(await page.isChecked('#follow-captions') && await page.isChecked('#follow-voice'))
  assert.ok(!await page.isChecked('#follow-music'))
  await page.waitForFunction(()=>document.querySelectorAll('.seq-tile canvas[data-loaded=yes]').length===2)
  await page.locator('#assembly').evaluate(el=>el.scrollTop=0)
  await page.screenshot({path:join(folder,'editor.png')})
  await page.setViewportSize({width:390,height:844})
  await page.locator('#seq-follow').scrollIntoViewIfNeeded()
  assert.ok(await page.locator('#seq-follow').evaluate(el=>el.scrollWidth<=el.clientWidth))
  await page.screenshot({path:join(folder,'mobile.png')})
  await page.setViewportSize({width:1440,height:1080})
  await click('#cut-render')
  await page.waitForSelector('#inspect-run:visible,#capture-alert:visible',{timeout:45000})
  assert.equal(await page.textContent('#capture-label'),'Assembly saved',await page.textContent('#capture-alert'))
  const result=(await saved()).versions[0].runs.at(-1)
  const report=JSON.parse(await readFile(join(dir(result.take),'report.json'),'utf8'))
  assert.equal(report.frames,90)
  assert.deepEqual(report.captions.cues,changed.subtitles.cues)
  assert.equal(report.mix.voice.start,30)
  assert.equal(report.mix.music.start,15)
  const pcm=ff('-i',join(dir(result.take),'movie.mp4'),'-ac','1','-ar','48000','-f','s16le','pipe:1')
  function peak(second) {
    let value=0
    for(let i=0;i<4800;i++) value=Math.max(value,Math.abs(pcm.readInt16LE((Math.round(second*48000)+i)*2)))
    return value
  }
  assert.ok(peak(.1)<50 && peak(.6)>2000 && peak(1.1)>2000 && peak(2.1)<50)
  assert.deepEqual(errors,[])
  console.log('Default and linked timing, undo, redo, reload, mobile and exported caption and audio timing passed')
} finally {
  await browser?.close()
  server.close()
}
