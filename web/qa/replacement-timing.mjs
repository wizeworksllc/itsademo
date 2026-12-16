import { once } from 'node:events'
import { mkdtemp,readFile,writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { start } from '../server.mjs'
import { sample } from '../public/model.mjs'
import { replacementClock,lengthOf,replaceFootage } from '../public/cut-plan.mjs'
import { defaultCaptions,captionPlan,retimeCaptions } from '../public/caption-plan.mjs'
import { chapterList } from '../local-assembly.mjs'
import { fixture,key,ff,dir } from './assembly-fixtures.mjs'

const frames=n=>({first:0,last:n-1})
const cue=(start,end,text='Line')=>({start,end,text})
const timed=(cues,clock)=>retimeCaptions({...defaultCaptions(),cues},clock).cues
{
  const old={...frames(60),freezes:[{frame:29,frames:30}]}
  const next={...frames(120),freezes:[{frame:59,frames:30}]}
  const clock=replacementClock(30,old,next)
  assert.deepEqual([0,30,45,60,72,90,105,120,145].map(clock.map),[0,30,60,90,102,120,150,180,205])
  assert.deepEqual(timed([cue(5,50),cue(55,72),cue(72,90),cue(95,145)],clock),
    [cue(5,70),cue(80,102),cue(102,120),cue(130,205)])
  const short=replacementClock(20,frames(100),frames(3))
  assert.deepEqual(timed([cue(0,20),cue(80,81),cue(99,100),cue(100,101),cue(120,130)],short),
    [cue(0,20),cue(20,21),cue(21,22),cue(22,23),cue(23,33)])
  assert.throws(()=>timed([cue(20,21),cue(21,22),cue(22,23),cue(23,24)],short),/Too few frames/)
  assert.throws(()=>timed([cue(10799995,10800000)],clock),/limit/)
  for (const speed of [.5,1,2,3,4]) for (const holds of [true,false]) {
    const prior={...frames(90),take:'old',speed,freezes:[{frame:1,frames:15},{frame:4,frames:20}]}
    const replacement=replaceFootage(prior,{take:'new',frames:120},{first:0,last:65,holds})
    const map=replacementClock(15,prior,replacement)
    const totals=Array.from({length:30+lengthOf(prior)},(_,i)=>map.map(i))
    assert.ok(totals.every((v,i)=>!i || v>=totals[i-1]))
    assert.equal(totals.at(-1),29+lengthOf(replacement))
    const cues=Array.from({length:10},(_,i)=>cue(13+i*6,19+i*6))
    captionPlan({...defaultCaptions(),cues:timed(cues,map)})
  }
}
console.log('Caption boundaries, dense lines, retained and removed freezes and all speeds passed')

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

const server=start(0)
await once(server,'listening')
const origin='http://127.0.0.1:'+server.address().port
let browser
try {
  const original=await fixture(true),candidate=await fixture(true)
  const folder=await mkdtemp('web/.local/retiming-')
  console.log(folder)
  const audio=async(hz,start)=>{
    const id=key(),path=join(folder,hz+'.wav')
    ff('-f','lavfi','-i','sine=frequency='+hz+':sample_rate=48000:duration=0.5',path)
    const res=await fetch(origin+'/studio-api/'+id+'/audio-import',{method:'POST',headers:{
      origin,'Content-Type':'application/octet-stream','X-Itsademo':'studio'},body:await readFile(path)})
    assert.equal(res.status,201)
    const {sha256,samples,peaks}=await res.json()
    return {id,sha256,samples,peaks,start,volume:100,loop:false,fadeIn:0,fadeOut:0}
  }
  const mix={original:0,voice:await audio(880,60),music:await audio(220,90)}
  const subtitles={...defaultCaptions(),burn:false,cues:[cue(0,30,'Start in the gallery.'),
    cue(30,60,'Choose New project.'),cue(60,90,'Enter the project name.'),cue(90,120,'Check your new project.')]}
  const draft=sample('https://studio.invalid')
  const assembly=[[0,29,'Gallery'],[30,89,'Name the project'],[90,119,'Result']].map(
    ([first,last,title])=>({...original.clip,first,last,title,mute:true}))
  const data={active:0,projects:[draft],entries:[{assembly,mix,subtitles,
    versions:[{at:original.run.at,draft,runs:[original.run,candidate.run]}]}]}
  browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
  const page=await browser.newPage({viewport:{width:1360,height:1080}})
  const errors=[]
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  page.setDefaultTimeout(12000)
  const click=s=>page.locator(s).click()
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('itsademo.studio.v1')).entries[0])
  const ready=()=>page.waitForSelector('#cut-render:enabled')
  await page.goto(origin+'/studio')
  await page.evaluate(d=>localStorage.setItem('itsademo.studio.v1',JSON.stringify(d)),data)
  await page.reload()
  await click('#assemble')
  await ready()
  await click('.cut-row:nth-child(2) button:first-child')
  await ready()
  const current=await saved()
  async function openChange() {
    await click('#cut-replace')
    await page.waitForSelector('#swap-apply:enabled')
    assert.ok(await page.isHidden('#swap-timing'))
    await page.selectOption('#swap-range','full')
    for (const key of ['captions','voice','music']) {
      assert.ok(!await page.isChecked('#swap-'+key))
      await page.check('#swap-'+key)
    }
  }
  await openChange()
  assert.match(await page.innerText('#swap-captions-change'),/3 lines/)
  assert.match(await page.innerText('#swap-voice-change'),/02.00 → 00:03.00/)
  await click('#swap-changes summary')
  assert.equal(await page.locator('#swap-changes li').count(),3)
  await page.fill('#swap-last','0')
  assert.ok(await page.isDisabled('#swap-apply'))
  assert.match(await page.innerText('#swap-error'),/Too few frames/)
  await page.selectOption('#swap-range','full')
  await page.setViewportSize({width:390,height:844})
  assert.ok(await page.locator('#swap').evaluate(el=>el.scrollWidth<=el.clientWidth))
  await page.locator('#swap-timing').screenshot({path:join(folder,'mobile.png')})
  await page.setViewportSize({width:1360,height:1200})
  await page.locator('#swap').evaluate(el=>el.scrollTop=0)
  await page.locator('#swap').screenshot({path:join(folder,'timing.png')})
  await click('#swap-cancel')
  assert.deepEqual(await saved(),current)
  await openChange()
  await page.route('**/preview',route=>route.abort(),{times:1})
  await click('#swap-preview')
  await page.waitForSelector('#swap-back:text("Back to replacement")')
  assert.ok(await page.isHidden('#swap-movie'))
  await page.keyboard.press('Escape')
  assert.ok(await page.isVisible('#swap'))
  assert.deepEqual(await saved(),current)
  const pending=page.waitForResponse(r=>r.url().endsWith('/preview') && r.status()===200,{timeout:45000})
  await click('#swap-preview')
  const preview=join(folder,'preview.mp4')
  await writeFile(preview,await (await pending).body())
  await page.waitForFunction(()=>document.querySelector('#swap-movie').textTracks[0]?.cues?.length===4)
  assert.deepEqual(await page.locator('#swap-movie').evaluate(v=>Array.from(v.textTracks[0].cues,c=>[c.startTime,c.endTime])),
    [[0,1],[1,3],[3,5],[5,6]])
  await click('#swap-back')
  assert.deepEqual(await saved(),current)
  await page.uncheck('#swap-music')
  await click('#swap-apply')
  await ready()
  assert.equal((await saved()).mix.music.start,90)
  assert.equal((await saved()).mix.voice.start,90)
  await click('#cut-undo')
  await ready()
  assert.deepEqual(await saved(),current)
  await openChange()
  await click('#swap-apply')
  await ready()
  const changed=await saved()
  assert.equal(changed.assembly[1].take,candidate.run.take)
  assert.deepEqual(changed.mix,{...mix,voice:{...mix.voice,start:90},music:{...mix.music,start:150}})
  assert.deepEqual(changed.subtitles.cues.map(c=>[c.start,c.end]),[[0,30],[30,90],[90,150],[150,180]])
  await click('#cut-undo')
  await ready()
  assert.deepEqual(await saved(),current)
  await click('#cut-redo')
  await ready()
  assert.deepEqual(await saved(),changed)
  await page.reload()
  await click('#assemble')
  await ready()
  await click('#cap-tab')
  await click('#cap-burn')
  await click('#mix-chapters')
  await click('#cut-replace')
  await page.waitForSelector('#swap-apply:enabled')
  await page.selectOption('#swap-range','full')
  assert.ok(!await page.isChecked('#swap-music'))
  await page.check('#swap-captions')
  const burned=page.waitForRequest(r=>r.url().endsWith('/preview'))
  await click('#swap-preview')
  assert.ok((await burned).postDataJSON().captions.burn)
  await page.waitForSelector('#swap-movie:visible',{timeout:45000})
  assert.equal(await page.locator('#swap-movie track').count(),0)
  await click('#swap-back')
  await click('#swap-cancel')
  await click('#cut-render')
  await page.waitForSelector('#inspect-run:visible,#capture-alert:visible',{timeout:45000})
  assert.equal(await page.textContent('#capture-label'),'Assembly saved',await page.textContent('#capture-alert'))
  const result=(await saved()).versions[0].runs.at(-1)
  const report=JSON.parse(await readFile(join(dir(result.take),'report.json'),'utf8'))
  assert.equal(report.frames,180)
  assert.deepEqual(report.captions.cues,changed.subtitles.cues)
  for (const file of [preview,join(dir(result.take),'movie.mp4')]) {
    const pcm=decode(file)
    assert.ok(level(pcm,2.1,880)<50 && level(pcm,3.1,880)>2000 && level(pcm,3.7,880)<50)
    assert.ok(level(pcm,3.1,220)<50 && level(pcm,5.1,220)>2000 && level(pcm,5.7,220)<50)
    assert.deepEqual((await chapterList(file)).map(c=>c.frame),[0,30,150])
  }
  await click('#inspect-run')
  await page.waitForSelector('#approve:enabled')
  assert.deepEqual(errors,[])
  console.log('Timing options, preview, clean subtitles, cancellation, undo, redo, reload, burned captions and audio onsets passed')
} finally {
  await browser?.close()
  server.close()
}
