import { once } from 'node:events'
import { mkdir,mkdtemp,readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { start } from '../server.mjs'
import { sample } from '../public/model.mjs'
import { defaultCaptions } from '../public/caption-plan.mjs'
import { cuts,replaceFootage,lengthOf } from '../public/cut-plan.mjs'
import { fixture,dir as takeDir } from './assembly-fixtures.mjs'
import { hashFile } from '../../src/evidence.js'

{
  const old={take:'old',first:10,last:19,freezes:[{frame:10,frames:30},{frame:11,frames:15}],
    camera:[0,12,18,24].map(frame=>({frame,x:.5,y:.5,zoom:1}))}
  const change=fields=>replaceFootage(old,{take:'new',frames:10},{first:0,last:9,mute:true,holds:true,effects:true,...fields})
  assert.deepEqual(change({}).camera.map(k=>k.frame),[0,2,8,9])
  assert.throws(()=>change({last:1}),/overlap/)
  assert.throws(()=>change({last:1,effects:false}),/Freezes/)
  assert.throws(()=>change({last:10}),/range/)
  assert.equal(lengthOf(change({last:0,effects:false,holds:false})),1)
  assert.equal(old.camera[0].frame,0)
}

const server=start(0)
await once(server,'listening')
const origin='http://127.0.0.1:'+server.address().port
let browser
try {
  await mkdir('web/.local',{recursive:true})
  const dir=await mkdtemp('web/.local/replace-footage-')
  browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
  const page=await browser.newPage({viewport:{width:1360,height:960}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(12000)
  const click=s=>page.locator(s).click()
  const ready=()=>page.waitForSelector('#cut-render:enabled')
  async function result(label) {
    await page.waitForSelector('#inspect-run:visible,#capture-alert:visible',{timeout:120000})
    assert.equal(await page.textContent('#capture-label'),label,await page.innerText('#capture'))
  }
  async function save(id,name) {
    const pending=page.waitForEvent('download')
    await click(id)
    const file=join(dir,name)
    await (await pending).saveAs(file)
    return file
  }
  await page.goto(origin+'/studio')
  console.log(dir)
  const original=await fixture(true)
  const hidden=await fixture(false)
  const edited={...original.clip,title:'Name your project',mute:true,speed:2,reviewIndex:0,
    freezes:[{frame:35,frames:15}],camera:[{frame:10,x:.5,y:.5,zoom:1},{frame:90,x:.5,y:.5,zoom:1.3}],
    annotations:[{type:'text',first:30,last:65,text:'Create a project',x:.4,y:.1,u:.5,v:.5,color:'#d92d32',size:90}]}
  const rest={...original.clip,first:105,last:119,title:'Result',mute:true}
  const subtitles={...defaultCaptions(),burn:false,cues:[{start:0,end:30,text:'Choose a name.'}]}
  const data={active:0,projects:[sample(origin)],entries:[{assembly:[edited,rest],subtitles,
    versions:[{draft:sample('https://studio.invalid'),at:original.run.at,runs:[original.run,{...hidden.run,maskPlan:{}}]}]}]}
  await page.evaluate(d=>localStorage.setItem('itsademo.studio.v1',JSON.stringify(d)),data)
  await page.reload()
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('itsademo.studio.v1')).entries[0])
  await page.waitForSelector('#timeline button')
  assert.equal(new URL(await page.inputValue('#url')).origin,origin)
  await click('#record')
  await click('#start-run')
  await result('Recording complete')
  const report=JSON.parse(await readFile(await save('#get-report','take.json'),'utf8'))
  await click('#capture .close')

  await click('#assemble')
  await ready()
  await click('#cut-replace')
  await page.waitForSelector('#swap-apply:enabled')
  assert.equal(await page.locator('#swap-source option').count(),1)
  assert.match(await page.innerText('#swap-info'),/privacy masks/)
  assert.equal(await page.inputValue('#swap-first'),'15')
  assert.equal(await page.inputValue('#swap-last'),'104')
  await page.fill('#swap-first','90')
  assert.equal(await page.inputValue('#swap-last'),'179')
  assert.equal(await page.getAttribute('#swap-impact','data-change'),'false')
  await page.fill('#swap-last','145')
  assert.equal(await page.inputValue('#swap-first'),'56')
  await page.locator('#swap-scrub').evaluate(el=>{el.value='25';el.dispatchEvent(new Event('input'))})
  await click('#swap-in')
  assert.equal(await page.inputValue('#swap-last'),'114')
  await page.locator('#swap-scrub').evaluate(el=>{el.value='150';el.dispatchEvent(new Event('input'))})
  await click('#swap-out')
  assert.equal(await page.inputValue('#swap-first'),'61')
  await page.fill('#swap-first',String(report.sceneTiming.end-1))
  assert.ok(await page.isDisabled('#swap-apply'))
  assert.ok(await page.isChecked('#swap-mute'))
  assert.equal(await page.locator('#swap-range option').count(),6)
  await page.selectOption('#swap-range','scene-1')
  const [first,last]=[report.sceneTiming.starts[1],report.sceneTiming.starts[2]-1]
  assert.equal(+await page.inputValue('#swap-first'),first)
  assert.equal(+await page.inputValue('#swap-last'),last)
  assert.equal(await page.getAttribute('#swap-impact','data-change'),'true')
  await click('#swap-play')
  await page.waitForFunction(n=>+document.querySelector('#swap-scrub').value>n,first+3)
  await click('#swap-play')
  await page.locator('#swap-scrub').evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('input'))},Math.round((first+last)/2))
  await page.waitForFunction(()=>[...document.querySelectorAll('#swap video')].every(v=>v.readyState>=2 && !v.seeking))
  await page.locator('#swap').screenshot({path:join(dir,'compare.png')})
  await page.setViewportSize({width:390,height:844})
  assert.ok(await page.locator('#swap').evaluate(el=>el.scrollWidth<=el.clientWidth))
  await page.locator('#swap').screenshot({path:join(dir,'phone.png')})
  await page.setViewportSize({width:1360,height:960})
  await page.keyboard.press('Escape')
  assert.deepEqual((await saved()).assembly,[edited,rest])
  await click('#cut-replace')
  await page.waitForSelector('#swap-apply:enabled')
  await page.selectOption('#swap-range','custom')
  await page.fill('#swap-first','110')
  assert.ok(await page.isDisabled('#swap-apply'))
  await page.selectOption('#swap-range','scene-1')
  await click('#swap-apply')
  await ready()
  const changed=await saved()
  const next=changed.assembly[0]
  assert.equal(next.first,first)
  assert.equal(next.last,last)
  assert.equal(next.take,changed.versions[1].runs[0].take)
  assert.equal(next.sha256,report.output.sha256)
  assert.equal(next.reviewIndex,undefined)
  assert.equal(next.title,edited.title)
  assert.equal(next.speed,2)
  assert.equal(next.camera.length,2)
  assert.equal(next.annotations[0].first,first+Math.round((last-first)*15/89))
  assert.equal(next.freezes[0].frame,first+Math.round((last-first)*20/89))
  assert.deepEqual(changed.assembly[1],rest)
  assert.deepEqual(changed.subtitles,subtitles)
  cuts(changed.assembly)
  await click('#cut-undo')
  await ready()
  assert.deepEqual((await saved()).assembly,[edited,rest])
  await click('#cut-redo')
  await ready()
  assert.deepEqual((await saved()).assembly,changed.assembly)
  await click('#cut-replace')
  await page.waitForSelector('#swap-apply:enabled')
  await page.setInputFiles('#swap-file',join(takeDir(original.run.take),'movie.mp4'))
  await page.waitForFunction(()=>document.querySelector('#swap-source').selectedOptions[0]?.textContent.includes('Imported MP4'))
  await page.waitForSelector('#swap-apply:enabled')
  await page.uncheck('#swap-effects')
  await page.uncheck('#swap-holds')
  await click('#swap-apply')
  await ready()
  const imported=await saved()
  assert.equal(imported.assembly.length,2)
  assert.equal(imported.assembly[0].take,imported.versions[1].runs.at(-1).take)
  for(const key of ['freezes','camera','annotations']) assert.equal(imported.assembly[0][key],undefined)
  await click('#cut-undo')
  await ready()
  await page.reload()
  await click('#assemble')
  await ready()
  assert.deepEqual((await saved()).assembly,changed.assembly)
  await click('#cut-render')
  await result('Assembly saved')
  const file=await save('#get-movie','Forma.mp4')
  const output=JSON.parse(await readFile(await save('#get-report','Forma.run.json'),'utf8'))
  assert.equal(output.output.sha256,await hashFile(file))
  assert.deepEqual(output.clips,cuts(changed.assembly,false))
  assert.equal(output.frames,lengthOf(next)+lengthOf(rest))
  assert.equal(await hashFile(join(takeDir(original.run.take),'movie.mp4')),original.run.video)
  await click('#inspect-run')
  await page.waitForSelector('#approve:enabled')
  assert.deepEqual(errors,[])
  console.log('Scene selection, source preview, staging, MP4 import, edits, undo, reload and export passed',file)
} finally {
  await browser?.close()
  server.close()
}
