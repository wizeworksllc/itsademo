import { once } from 'node:events'
import { mkdtemp,readFile } from 'node:fs/promises'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { start } from '../server.mjs'
import { sample } from '../public/model.mjs'
import { defaultCaptions } from '../public/caption-plan.mjs'
import { reuseChapter } from '../public/chapter-reuse.mjs'
import { fixture,dir } from './assembly-fixtures.mjs'

const cue=(start,end,text)=>({start,end,text})
const captions=(...cues)=>({...defaultCaptions(),cues})
const options={from:1,index:1,mode:'insert',captions:'copy',follow:{voice:true}}
{
  const clip={take:'0'.repeat(64),sha256:'1'.repeat(64),finishedAt:new Date().toISOString(),
    title:'Test',first:0,last:59,mute:false}
  const incoming={...clip,speed:2,reviewIndex:8}
  const current={clips:[clip,{...clip,reviewIndex:3},clip],selection:0,
    subtitles:captions(cue(0,80,'A'),cue(80,100,'B'),cue(100,180,'C')),mix:{voice:{start:120},music:{start:140}}}
  const saved={clips:[clip,incoming,clip],subtitles:{...captions(cue(55,75,'X'),cue(75,92,'Y')),burn:false}}
  const original=structuredClone({saved,current})
  const inserted=reuseChapter(current,saved,options).next
  assert.deepEqual(inserted.subtitles.cues,[cue(0,60,'A'),cue(60,75,'X'),cue(75,90,'Y'),cue(90,110,'A'),cue(110,130,'B'),cue(130,210,'C')])
  assert.equal(inserted.subtitles.burn,true)
  assert.equal(inserted.mix.voice.start,150)
  assert.equal(inserted.mix.music.start,140)
  assert.equal(inserted.clips[1].reviewIndex,undefined)
  const replaced=reuseChapter(current,saved,{...options,mode:'replace'})
  assert.deepEqual(replaced.next.subtitles.cues,[cue(0,60,'A'),cue(60,75,'X'),cue(75,90,'Y'),cue(90,150,'C')])
  assert.equal(replaced.affected,3)
  assert.equal(replaced.next.mix.voice.start,90)
  assert.equal(replaced.next.clips[1].reviewIndex,3)
  const moved=reuseChapter(current,saved,{...options,mode:'replace',captions:'follow'}).next
  assert.deepEqual(moved.subtitles.cues,[cue(0,70,'A'),cue(70,80,'B'),cue(80,150,'C')])
  const empty=reuseChapter({clips:[]},saved,{...options,index:0}).next
  assert.equal(empty.subtitles.burn,false)
  assert.deepEqual(empty.subtitles.cues,[cue(0,15,'X'),cue(15,30,'Y')])
  const card={title:'Intro',subtitle:'',card:'opening',frames:45,brand:'2'.repeat(64)}
  const styled=reuseChapter({clips:[{...clip,transition:'fade',brand:'3'.repeat(64)}]},
    {clips:[card]},{...options,from:0,captions:'fixed'}).next
  assert.equal(styled.clips[1].brand,'3'.repeat(64))
  assert.equal(styled.clips[1].transition,'fade')
  assert.throws(()=>reuseChapter({clips:Array(24).fill(clip)},saved,options),/limit/)
  const many=Array.from({length:500},(_,i)=>cue(i*2,i*2+1,'Text'))
  assert.throws(()=>reuseChapter({...current,subtitles:captions(...many)},saved,options),/limit/)
  const splice={...options,from:[2,0],mode:'replace',through:2}
  const across={...saved,subtitles:captions(cue(0,50,'A'),cue(50,100,'Spans the gap'),cue(100,150,'A'))}
  const joined=reuseChapter(current,across,splice).next
  assert.deepEqual(joined.subtitles.cues,[cue(0,60,'A'),cue(60,110,'A'),cue(110,130,'Spans the gap'),cue(130,180,'A')])
  assert.equal(joined.clips[1].reviewIndex,3)
  const shorter=reuseChapter(current,saved,{...splice,from:[1],captions:'follow'}).next
  assert.equal(shorter.mix.voice.start,75)
  assert.equal(shorter.mix.music.start,140)
  assert.equal(shorter.clips[1].reviewIndex,undefined)
  assert.deepEqual(shorter.subtitles.cues,[cue(0,65,'A'),cue(65,70,'B'),cue(70,90,'C')])
  // The duration stays constant, but the boundary between the chapters moves.
  const reshaped={clips:[{...clip,speed:2},{...clip,last:89}]}
  const aligned=reuseChapter(current,reshaped,{...splice,from:[0,1],captions:'follow'}).next
  assert.equal(aligned.mix.voice.start,90)
  assert.deepEqual(aligned.subtitles.cues,[cue(0,70,'A'),cue(70,80,'B'),cue(80,180,'C')])
  const group=reuseChapter(current,saved,{...options,from:[0,1,2],captions:'follow'}).next
  assert.equal(group.mix.voice.start,270)
  assert.deepEqual(group.subtitles.cues,[cue(0,60,'A'),cue(210,230,'A'),cue(230,250,'B'),cue(250,330,'C')])
  assert.throws(()=>reuseChapter(current,saved,{...options,from:[]}),/Select at least/)
  assert.throws(()=>reuseChapter(current,saved,{...splice,through:0}),/destination/)
  assert.throws(()=>reuseChapter({clips:Array(23).fill(clip)},saved,{...options,from:[0,1]}),/limit/)
  assert.deepEqual({saved,current},original)
}
console.log('Crossing captions, timing, review source, brand, chapter and cue limits passed')

const server=start(0)
await once(server,'listening')
const origin='http://127.0.0.1:'+server.address().port
let browser
try {
  const folder=await mkdtemp('web/.local/reuse-')
  console.log(folder)
  const {clip,run}=await fixture(true)
  const a={...clip,title:'Project gallery',first:0,last:59}
  const b={...clip,title:'Create a project',first:60,last:119}
  const faster={...b,title:'Quick project setup',speed:2}
  const draft=sample('https://studio.invalid')
  const cut={name:'Quick walkthrough',at:Date.now(),clips:[a,faster],mix:{original:50},
    subtitles:{...captions(cue(0,60,'Browse.'),cue(60,90,'Choose New project.')),burn:false},selection:0,index:0,offset:0}
  const entry={assembly:[a,b],subtitles:captions(cue(0,60,'Gallery.'),cue(60,120,'Start.')),
    mix:{original:85},savedCuts:[cut],follow:{captions:true},versions:[{at:run.at,draft,runs:[run]}]}
  const data={active:0,projects:[draft],entries:[entry]}
  browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
  const page=await browser.newPage({viewport:{width:1360,height:1000}})
  const errors=[]
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  page.setDefaultTimeout(10000)
  const click=s=>page.locator(s).click()
  const select=(id,i)=>page.selectOption('#reuse-'+id,{index:i})
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('itsademo.studio.v1')).entries[0])
  const previewReady=()=>page.waitForFunction(()=>{const v=document.querySelector('#playback-a');return !v.hidden && !v.seeking && v.readyState>=2},null,{timeout:30000})
  const ready=()=>page.waitForSelector('#cut-render:enabled')
  const open=async()=>{
    await page.evaluate(d=>localStorage.setItem('itsademo.studio.v1',JSON.stringify(d)),data)
    await page.reload()
    await click('#assemble')
    await ready()
    await click('#cut-saved')
  }
  const use=async()=>{
    assert.equal(await page.locator('#saved-list article > details[open]').count(),0)
    await page.getByRole('button',{name:'Use chapter',exact:true}).click()
  }
  const apply=async()=>{
    await click('#reuse-apply')
    await page.waitForSelector('#chapter-reuse',{state:'hidden'})
    await ready()
  }
  await page.goto(origin+'/studio')
  await open()
  const baseline=await saved()
  await click('#saved-list article > div button:first-child')
  await previewReady()
  await page.selectOption('#playback-chapter','1')
  await click('#playback-use')
  assert.equal(await page.locator('#reuse-source').evaluate(el=>el.selectedIndex),1)
  assert.equal(await page.inputValue('#reuse-captions'),'follow')
  await select('captions',2)
  await select('target',1)
  assert.match(await page.textContent('#reuse-duration'),/0:04.00 → 0:05.00/)
  await click('#reuse-compare summary')
  await page.waitForSelector('#reuse-compare time')
  assert.match(await page.textContent('#reuse-compare'),/Proposed edit.*Choose New project\./s)
  await click('#reuse-preview')
  await previewReady()
  assert.ok(await page.isHidden('#playback-use'))
  assert.equal(await page.textContent('#playback-saved'),'Proposed edit')
  assert.equal(await page.locator('#playback-a').evaluate(v=>Math.floor(v.currentTime*30)),60)
  await click('#playback-current')
  await page.waitForSelector('#playback-b:visible',{timeout:30000})
  await click('#playback-back')
  assert.ok(await page.isVisible('#chapter-reuse'))
  assert.deepEqual(await saved(),baseline)
  await apply()
  const inserted=await saved()
  assert.deepEqual(inserted.assembly,[a,faster,b])
  assert.deepEqual(inserted.subtitles.cues,[cue(0,60,'Gallery.'),cue(60,90,'Choose New project.'),cue(90,150,'Start.')])
  assert.deepEqual(inserted.savedCuts,baseline.savedCuts)
  assert.deepEqual(inserted.mix,baseline.mix)
  await click('#cut-undo')
  await ready()
  assert.deepEqual(await saved(),baseline)
  await click('#cut-saved')
  await use()
  await select('source',1)
  await select('mode',1)
  await select('target',1)
  await select('captions',2)
  await page.locator('#chapter-reuse').screenshot({path:join(folder,'chapter.png')})
  await page.setViewportSize({width:390,height:844})
  assert.ok(await page.locator('#chapter-reuse').evaluate(el=>el.scrollWidth<=el.clientWidth))
  await page.screenshot({path:join(folder,'mobile.png')})
  await page.setViewportSize({width:1360,height:1000})
  await page.route('**/clip-info',route=>route.fulfill({status:409,json:{error:'Recording changed.'}}),{times:1})
  await click('#reuse-apply')
  await page.waitForSelector('#reuse-error:visible')
  assert.equal(await page.textContent('#reuse-error'),'Recording changed.')
  assert.deepEqual(await saved(),baseline)
  await apply()
  const replaced=await saved()
  assert.deepEqual(replaced.assembly,[a,faster])
  assert.equal(replaced.subtitles.burn,true)
  assert.deepEqual(replaced.subtitles.cues,[cue(0,60,'Gallery.'),cue(60,90,'Choose New project.')])
  assert.equal(replaced.savedCuts.length,2)
  assert.deepEqual(replaced.savedCuts[0].clips,baseline.assembly)
  await click('#cut-undo')
  await ready()
  assert.deepEqual((await saved()).assembly,baseline.assembly)
  await click('#cut-redo')
  await ready()
  assert.deepEqual(await saved(),replaced)
  await page.reload()
  await click('#assemble')
  await ready()
  await click('#cut-render')
  await page.waitForSelector('#inspect-run:visible,#capture-alert:visible',{timeout:45000})
  assert.equal(await page.textContent('#capture-label'),'Assembly saved',await page.textContent('#capture-alert'))
  const result=(await saved()).versions[0].runs.at(-1)
  const report=JSON.parse(await readFile(join(dir(result.take),'report.json'),'utf8'))
  assert.equal(report.frames,90)
  assert.deepEqual(report.captions.cues,replaced.subtitles.cues)
  assert.equal(report.mix.original,85)
  assert.equal(report.clips[1].speed,2)
  // A different saved brand should not restyle the destination.
  const [brand,other]=await page.evaluate(async()=>{
    const {storeKit,builtin}=await import('/brand-kit.mjs')
    const kit=await builtin()
    return Promise.all([storeKit({...kit,name:'Current artwork'}),storeKit({...kit,name:'Older artwork'})])
  })
  draft.brand=brand
  cut.clips.push({card:'opening',title:'Start here',frames:45,subtitle:'',brand:other.id})
  await open()
  await page.waitForFunction(()=>document.querySelector('#cut-brand').textContent==='Current artwork')
  await use()
  await select('source',2)
  await select('target',0)
  await apply()
  const styled=await saved()
  assert.equal(styled.assembly[0].brand,brand.id)
  assert.equal(styled.savedCuts[0].clips[2].brand,other.id)
  assert.equal(await page.inputValue('#cut-headline'),'Start here')
  await click('#cut-undo')
  await ready()
  assert.deepEqual((await saved()).assembly,entry.assembly)
  cut.clips.pop()
  run.maskPlan={masks:[]}
  await open()
  await use()
  assert.ok(await page.isDisabled('#reuse-apply'))
  await click('#reuse-original')
  assert.ok(await page.isEnabled('#reuse-apply'))
  await select('source',1)
  assert.ok(await page.isDisabled('#reuse-apply'))
  await click('#reuse-multiple')
  await click('#reuse-all')
  assert.match(await page.textContent('#reuse-risk-text'),/chapters 1, 2/)
  await click('#reuse-original')
  await page.locator('#reuse-list input').first().uncheck()
  assert.ok(await page.isDisabled('#reuse-apply'))
  await click('#reuse-cancel')
  assert.ok(await page.isVisible('#saved-cuts'))
  delete run.maskPlan
  const second=await fixture(true)
  entry.versions[0].runs.push(second.run)
  const end={...second.clip,first:75,last:119,title:'Check the result'}
  const intro={card:'opening',title:'Product tour',frames:45,subtitle:'',brand:other.id}
  cut.clips=[intro,a,{...a,title:'Skipped step',last:29},faster,end]
  cut.subtitles=captions(cue(0,45,'Welcome.'),cue(45,105,'Browse.'),cue(105,135,'Skip me.'),
    cue(135,165,'Create.'),cue(165,210,'Complete.'))
  await open()
  const prior=await saved()
  await use()
  await click('#reuse-multiple')
  await click('#reuse-clear')
  assert.ok(await page.isDisabled('#reuse-apply') && await page.isDisabled('#reuse-preview'))
  await click('#reuse-all')
  await page.locator('#reuse-list input').nth(2).uncheck()
  await select('mode',1)
  await select('target',0)
  await select('through',1)
  await select('captions',2)
  assert.match(await page.textContent('#reuse-count'),/4 selected/)
  assert.match(await page.textContent('#reuse-impact'),/Replaces chapters 1–2/)
  await page.locator('#chapter-reuse').screenshot({path:join(folder,'multiple.png')})
  await page.setViewportSize({width:390,height:844})
  assert.ok(await page.locator('#chapter-reuse').evaluate(el=>el.scrollWidth<=el.clientWidth))
  assert.ok(await page.locator('#reuse-actions').evaluate(el=>el.getBoundingClientRect().bottom<=el.closest('dialog').getBoundingClientRect().bottom))
  await page.screenshot({path:join(folder,'multiple-mobile.png')})
  await page.setViewportSize({width:1360,height:1000})
  await click('#reuse-preview')
  await previewReady()
  assert.equal(await page.locator('#playback-a').evaluate(v=>Math.round(v.duration*30)),180)
  await click('#playback-back')
  assert.deepEqual(await saved(),prior)
  // Fail on the last unique source after the card and both trims of the first source.
  let checks=0
  page.on('request',r=>{if (r.url().endsWith('/'+run.take+'/clip-info')) checks++})
  await page.route('**/'+second.run.take+'/clip-info',route=>route.fulfill({status:409,json:{error:'Recording changed.'}}),{times:1})
  await click('#reuse-apply')
  await page.waitForSelector('#reuse-error:visible')
  assert.match(await page.textContent('#reuse-error'),/Check the result.*Recording changed/)
  assert.equal(checks,1)
  assert.deepEqual(await saved(),prior)
  let unlock
  const pending=new Promise(resolve=>unlock=resolve)
  const lastCheck=page.waitForRequest(r=>r.url().endsWith('/'+second.run.take+'/clip-info'))
  await page.route('**/'+second.run.take+'/clip-info',async route=>{await pending;await route.abort()},{times:1})
  await click('#reuse-apply')
  await lastCheck
  await click('#reuse-cancel')
  unlock()
  assert.ok(await page.isVisible('#saved-cuts'))
  assert.deepEqual(await saved(),prior)
  await page.getByRole('button',{name:'Use chapter',exact:true}).click()
  await click('#reuse-multiple')
  await click('#reuse-all')
  await page.locator('#reuse-list input').nth(2).uncheck()
  await select('mode',1)
  await select('target',0)
  await select('through',1)
  await select('captions',2)
  await apply()
  const batch=await saved()
  assert.deepEqual(batch.assembly,[{...intro,brand:brand.id},a,faster,end])
  assert.deepEqual(batch.savedCuts[0].clips,prior.assembly)
  assert.deepEqual(batch.savedCuts[1],cut)
  assert.deepEqual(batch.subtitles.cues,[cue(0,45,'Welcome.'),cue(45,105,'Browse.'),cue(105,135,'Create.'),cue(135,180,'Complete.')])
  await click('#cut-undo')
  await ready()
  assert.deepEqual((await saved()).assembly,prior.assembly)
  assert.deepEqual((await saved()).subtitles,prior.subtitles)
  await click('#cut-redo')
  await ready()
  assert.deepEqual(await saved(),batch)
  await page.reload()
  await click('#assemble')
  await ready()
  await click('#cut-render')
  await page.waitForSelector('#inspect-run:visible,#capture-alert:visible',{timeout:45000})
  assert.equal(await page.textContent('#capture-label'),'Assembly saved',await page.textContent('#capture-alert'))
  const completed=(await saved()).versions[0].runs.at(-1)
  const exported=JSON.parse(await readFile(join(dir(completed.take),'report.json'),'utf8'))
  assert.equal(exported.frames,180)
  assert.deepEqual(exported.clips.map(c=>c.title),batch.assembly.map(c=>c.title))
  assert.deepEqual(exported.captions.cues,batch.subtitles.cues)
  console.log('Multi-select, skipped chapters, replacement range, repeated sources, failed final check, mobile, undo and export passed')
  assert.deepEqual(errors,[])
  console.log('Chapter selection, insert, replace, private footage, failed verification, comparison, undo, recovery, reload and final export passed')
} finally {
  await browser?.close()
  server.close()
}
