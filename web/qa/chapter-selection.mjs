import { once } from 'node:events'
import { mkdtemp,readFile } from 'node:fs/promises'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { start } from '../server.mjs'
import { sample } from '../public/model.mjs'
import { defaultCaptions } from '../public/caption-plan.mjs'
import { planSelection } from '../public/chapter-selection.mjs'
import { fixture,dir,key,ff } from './assembly-fixtures.mjs'

const cue=(start,end,text)=>({start,end,text})
const titles=['Gallery','Choose a template','Create a project','Check the result']
const chapters=clip=>titles.map((title,i)=>({...clip,first:i*30,last:i*30+29,title}))
const subtitles={...defaultCaptions(),cues:titles.map((title,i)=>cue(i*30,i*30+30,title))}
{
  const clips=chapters({take:'repeat'}).map((c,reviewIndex)=>({...c,reviewIndex}))
  const draft={clips,mix:{original:70,voice:{start:35},music:{start:95}},subtitles,selection:2}
  const opts={indices:[2,0],audio:{voice:'follow',music:'follow'},captions:'follow'}
  const original=structuredClone(draft)
  const moved=planSelection(draft,{...opts,mode:'move',after:3}).next
  assert.deepEqual(moved.clips.map(c=>c.reviewIndex),[1,3,0,2])
  assert.deepEqual(moved.subtitles.cues.map(c=>c.text),[titles[1],titles[3],titles[0],titles[2]])
  assert.equal(moved.mix.voice.start,5)
  assert.equal(moved.mix.music.start,35)
  assert.equal(moved.selection,3)
  const removed=planSelection(draft,{...opts,mode:'remove',indices:[1,3]}).next
  assert.equal(removed.mix.voice.start,30)
  assert.equal(removed.mix.music.start,60)
  assert.deepEqual(removed.subtitles.cues,[cue(0,30,titles[0]),cue(30,60,titles[2])])
  const duplicated=planSelection(draft,{...opts,mode:'duplicate',after:0,captions:'copy'}).next
  assert.deepEqual(duplicated.clips.map(c=>c.reviewIndex),[0,undefined,undefined,1,2,3])
  assert.deepEqual(duplicated.subtitles.cues.map(c=>c.text),[titles[0],titles[0],titles[2],...titles.slice(1)])
  assert.equal(duplicated.mix.voice.start,95)
  const saved=planSelection(draft,{...opts,mode:'save',captions:'include',audio:{music:'include'}}).next
  assert.deepEqual(saved.mix,{original:70,music:{start:0}})
  assert.deepEqual(saved.clips,[clips[0],clips[2]])
  assert.deepEqual(saved.subtitles.cues,removed.subtitles.cues)
  const spanning={...draft,subtitles:{...subtitles,cues:[cue(5,73,'Across chapters')]}}
  assert.deepEqual(planSelection(spanning,{...opts,mode:'save',captions:'include'}).next.subtitles.cues,[cue(5,43,'Across chapters')])
  assert.throws(()=>planSelection(draft,{...opts,mode:'move',after:2}),/where/)
  assert.throws(()=>planSelection({...draft,clips:Array(23).fill(clips[0])},{...opts,mode:'duplicate'}),/24/)
  assert.deepEqual(draft,original)
}
console.log('Nonadjacent chapters, repeated recordings, cue selection, crossing lines, removed audio starts and limits passed')

const server=start(0)
await once(server,'listening')
const origin='http://127.0.0.1:'+server.address().port
let browser
try {
  const folder=await mkdtemp('web/.local/selection-')
  console.log(folder)
  const {clip,run}=await fixture(true)
  const path=join(folder,'tone.wav'),id=key()
  ff('-f','lavfi','-i','sine=frequency=880:sample_rate=48000:duration=0.4',path)
  const res=await fetch(origin+'/studio-api/'+id+'/audio-import',{method:'POST',headers:{
    origin,'Content-Type':'application/octet-stream','X-Itsademo':'studio'},body:await readFile(path)})
  assert.equal(res.status,201)
  const {sha256,samples,peaks}=await res.json()
  const mix={original:0,voice:{id,sha256,samples,peaks,start:60,volume:100,loop:false,fadeIn:0,fadeOut:0}}
  const draft=sample('https://studio.invalid')
  const entry={assembly:chapters(clip),mix,subtitles,follow:{captions:true,voice:true},versions:[{at:run.at,draft,runs:[run]}]}
  const data={active:0,projects:[draft],entries:[entry]}
  browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
  const page=await browser.newPage({viewport:{width:1360,height:1020}})
  const errors=[]
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  page.setDefaultTimeout(10000)
  const click=s=>page.locator(s).click()
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('itsademo.studio.v1')).entries[0])
  const ready=()=>page.waitForSelector('#cut-render:enabled')
  async function boot() {await page.reload();await click('#assemble');await ready()}
  async function open(mode='save') {
    await click('#cut-batch')
    await click('#batch-clear')
    assert.ok(await page.isDisabled('#batch-apply'))
    assert.ok(await page.isDisabled('#batch-check'))
    await page.locator('#batch-list input').nth(0).check()
    await page.locator('#batch-list input').nth(2).check()
    await page.selectOption('#batch-mode',mode)
  }
  const apply=async()=>{
    await click('#batch-apply')
    await page.waitForSelector('#chapter-selection',{state:'hidden'})
    await ready()
  }
  const undo=async()=>{await click('#cut-undo');await ready()}
  await page.goto(origin+'/studio')
  await page.evaluate(d=>localStorage.setItem('itsademo.studio.v1',JSON.stringify(d)),data)
  await boot()
  const baseline=await saved()
  await page.screenshot({path:join(folder,'assembly.png')})
  await open('move')
  await page.selectOption('#batch-target','3')
  await page.keyboard.press('Control+z')
  assert.deepEqual(await saved(),baseline)
  await apply()
  const moved=await saved()
  assert.deepEqual(moved.assembly.map(c=>c.title),[titles[1],titles[3],titles[0],titles[2]])
  assert.equal(moved.mix.voice.start,90)
  await undo()
  assert.deepEqual(await saved(),baseline)
  await click('#cut-redo')
  await ready()
  assert.deepEqual(await saved(),moved)
  await undo()
  await open('duplicate')
  await page.selectOption('#batch-target','1')
  await page.selectOption('#batch-captions','copy')
  await apply()
  assert.deepEqual((await saved()).assembly.map(c=>c.first),[0,30,0,60,60,90])
  assert.equal((await saved()).subtitles.cues.length,6)
  await undo()
  await open('remove')
  await apply()
  const removed=await saved()
  assert.deepEqual(removed.assembly.map(c=>c.first),[30,90])
  assert.deepEqual(removed.savedCuts[0].clips,baseline.assembly)
  await undo()
  const before=await saved()
  assert.deepEqual(before.assembly,baseline.assembly)
  await open('remove')
  await click('#batch-all')
  assert.equal(await page.textContent('#batch-apply'),'Remove all chapters')
  assert.ok(await page.isDisabled('#batch-preview'))
  await click('#batch-apply')
  assert.deepEqual((await saved()).assembly,[])
  assert.deepEqual((await saved()).subtitles,subtitles)
  await undo()
  assert.deepEqual(await saved(),before)
  await open()
  await click('#batch-apply')
  assert.match(await page.textContent('#batch-error'),/name/)
  assert.equal(await page.inputValue('#batch-voice'),'omit')
  await page.selectOption('#batch-voice','include')
  await page.fill('#batch-name','Quick walkthrough')
  await click('#batch-preview')
  await page.waitForFunction(()=>document.querySelector('#playback-a').readyState>=2,null,{timeout:30000})
  assert.equal(await page.locator('#playback-a').evaluate(v=>Math.round(v.duration*30)),60)
  await click('#playback-back')
  assert.deepEqual(await saved(),before)
  await page.locator('#chapter-selection').screenshot({path:join(folder,'editor.png')})
  await page.setViewportSize({width:390,height:844})
  assert.ok(await page.locator('#chapter-selection').evaluate(el=>el.scrollWidth<=el.clientWidth))
  await page.screenshot({path:join(folder,'mobile.png')})
  await page.setViewportSize({width:1360,height:1020})
  // Simulate another tab saving. Failed writes must not leak into a retry.
  const original=await page.evaluate(()=>localStorage.getItem('itsademo.studio.v1'))
  await page.evaluate(data=>localStorage.setItem('itsademo.studio.v1',data+' '),original)
  await click('#batch-apply')
  assert.match(await page.textContent('#batch-error'),/Could not save/)
  await page.evaluate(data=>localStorage.setItem('itsademo.studio.v1',data),original)
  await apply()
  const created=await saved()
  assert.equal(created.savedCuts[0].name,'Quick walkthrough')
  assert.equal(created.savedCuts[0].mix.voice.start,0)
  assert.deepEqual(created.savedCuts[0].clips.map(c=>c.first),[0,60])
  assert.deepEqual({...created,savedCuts:created.savedCuts.slice(1)},before)
  await click('#saved-cuts .close')
  await open()
  await page.fill('#batch-name','QUICK WALKTHROUGH')
  await click('#batch-apply')
  assert.match(await page.textContent('#batch-error'),/already exists/)
  await click('#batch-cancel')
  assert.deepEqual(await saved(),created)
  await boot()
  await click('#cut-saved')
  await page.getByRole('button',{name:'Restore Quick walkthrough'}).click()
  await ready()
  await click('#cut-render')
  await page.waitForSelector('#inspect-run:visible,#capture-alert:visible',{timeout:45000})
  assert.equal(await page.textContent('#capture-label'),'Assembly saved',await page.textContent('#capture-alert'))
  const result=(await saved()).versions[0].runs.at(-1)
  const report=JSON.parse(await readFile(join(dir(result.take),'report.json'),'utf8'))
  assert.equal(report.frames,60)
  assert.deepEqual(report.clips.map(c=>c.title),[titles[0],titles[2]])
  assert.deepEqual(report.captions.cues,[cue(0,30,titles[0]),cue(30,60,titles[2])])
  assert.equal(report.mix.voice.start,0)
  assert.deepEqual(errors,[])
  console.log('Move, duplicate, remove, undo, recovery, mobile, preview, new cut isolation, restore and MP4 export passed')
} finally {
  await browser?.close()
  server.close()
}
