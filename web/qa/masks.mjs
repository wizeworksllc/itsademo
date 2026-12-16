import assert from 'node:assert/strict'
import { once } from 'node:events'
import { execFileSync } from 'node:child_process'
import { randomBytes,createHash } from 'node:crypto'
import { mkdir,readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { start } from '../server.mjs'
import { sample } from '../public/model.mjs'

const server = start(0)
await once(server,'listening')
const origin = 'http://127.0.0.1:'+server.address().port
const browser = await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
try {
  await mkdir('web/.local',{recursive:true})
  const page = await browser.newPage({viewport:{width:1280,height:880}})
  page.setDefaultTimeout(10000)
  const errors=[]
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  const click = sel=>page.locator(sel).click()
  const data = ()=>page.evaluate(()=>JSON.parse(localStorage.getItem('itsademo.studio.v1')).entries[0])
  const screenshot = tag=>page.screenshot({path:'web/.local/masks-'+tag+'.png'})
  const fits = async sel=>assert.ok(await page.locator(sel).evaluate(el=>el.scrollWidth<=el.clientWidth))
  const record = async ()=>{
    await click('#start-run')
    await page.waitForSelector('#inspect-run:visible',{timeout:50000})
    assert.equal(await page.textContent('#capture-label'),'Recording complete',await page.textContent('#capture-alert'))
    await click('#inspect-run')
    await page.waitForSelector('#approve:enabled')
    assert.equal(await page.textContent('#video-check'),'Hash matches')
  }

  await page.goto(origin+'/studio')
  const demo = sample(origin)
  demo.scenes.length = 1
  demo.zoom = false
  await page.evaluate(d=>localStorage.setItem('itsademo.studio.v1',JSON.stringify({active:0,projects:[d]})),demo)
  await page.reload()

  await click('#record')
  await record()
  await click('#approve')
  const prior = (await data()).approval
  const createLink = async ()=>{
    await click('#share-create')
    await page.waitForSelector('#share-url:visible')
    const url = new URL(await page.inputValue('#share-url'))
    return origin+'/view/'+url.hash.slice(1)
  }
  const stream = async link=>link+'/'+(await (await fetch(link)).json()).revision+'.mp4'
  const videoHash = async link=>{
    const res = await fetch(await stream(link))
    assert.equal(res.status,200)
    return createHash('sha256').update(Buffer.from(await res.arrayBuffer())).digest('hex')
  }
  await click('#share-reviewed')
  const approvedLink = await createLink()
  const initialStream = await stream(approvedLink)
  await click('#share .close')
  await click('#edit-masks')
  await page.waitForSelector('#mask-surface:visible')
  assert.ok(await page.isDisabled('#render-masks'))
  const {x,y,width,height} = await page.locator('#mask-surface').boundingBox()
  await page.mouse.move(x+width*.08,y+height*.02)
  await page.mouse.down()
  await page.mouse.move(x+width*.28,y+height*.10,{steps:8})
  await page.mouse.up()
  const set = async (key,value)=>{
    await page.fill('#mask-'+key,String(value))
    await page.press('#mask-'+key,'Tab')
  }
  await set('frame',3)
  await click('#mask-next')
  await click('#mask-in')
  await set('last',12)
  await click('#mask-copy')
  assert.equal(await page.locator('#mask-rows button').count(),2)
  await click('#mask-remove')
  await click('#mask-prev')
  assert.equal(await page.locator('.mask-box').count(),0)
  await click('#mask-next')
  assert.equal(await page.locator('.mask-box').count(),1)
  await screenshot('editor')
  await page.setViewportSize({width:390,height:844})
  await fits('#masks')
  await screenshot('phone')
  await page.setViewportSize({width:1280,height:880})
  const download = page.waitForEvent('download')
  await click('#export-masks')
  const plan = JSON.parse(await readFile(await (await download).path(),'utf8'))
  assert.equal(plan.sha256,prior.sha256)
  assert.equal(plan.ranges[0].first,4)
  assert.equal(plan.ranges[0].last,12)
  assert.equal(plan.ranges.length,1)
  assert.deepEqual((await data()).versions[0].runs[0].maskPlan,plan)
  assert.ok(plan.ranges[0].boxes[0].width>plan.width*.19)
  await click('#masks .close')
  await click('#edit-masks')
  await page.waitForSelector('#mask-rows button')
  assert.equal(await page.inputValue('#mask-first'),'4')
  const post = async (changes,from=origin)=>fetch(origin+'/studio-api/'+randomBytes(32).toString('hex')+'/mask',{
    method:'POST',headers:{origin:from,'Content-Type':'application/json','X-Itsademo':'studio'},
    body:JSON.stringify({source:prior.take,plan:{...plan,...changes}})
  })
  assert.equal((await post({},'https://example.com')).status,403)
  assert.equal((await post({sha256:'0'.repeat(64)})).status,400)
  assert.equal((await post({frames:plan.frames+1})).status,400)
  const invalid = structuredClone(plan)
  invalid.ranges[0].boxes[0].x = plan.width
  assert.equal((await post(invalid)).status,400)
  assert.equal((await post({ranges:Array(65).fill(plan.ranges[0])})).status,400)
  console.log('Drawing, inclusive frame controls, plan export, persistence, mobile layout and rejection checks passed')
  await click('#render-masks')
  await page.waitForSelector('#inspect-run:visible,#capture-alert:visible',{timeout:40000})
  assert.equal(await page.textContent('#capture-label'),'Masked copy saved',await page.innerText('#capture'))
  const result = (await data()).versions[0].runs.at(-1)
  assert.ok(result.masked && result.take!==prior.take)
  assert.deepEqual((await data()).approval,prior)
  await click('#inspect-run')
  await page.waitForSelector('#approve:enabled')
  assert.ok(await page.isHidden('#edit-masks'))
  assert.equal(await page.textContent('#video-check'),'Hash matches')
  await click('#run-steps .mask-jumps button:last-child')
  assert.equal(await page.locator('#movie').evaluate(el=>Math.floor(el.currentTime*30)),12)
  await screenshot('review')
  await page.reload()
  await click('#latest-take')
  await click('#inspect-run')
  await page.waitForSelector('#run-steps .mask-jumps button:enabled')
  assert.deepEqual((await data()).approval,prior)
  await click('#share-reviewed')
  assert.match(await page.textContent('#share-source option:checked'),/Masked copy/)
  await page.selectOption('#share-source',{label:await page.textContent('#share-source option:last-child')})
  let warning
  page.once('dialog',async dialog=>{warning=dialog.message();await dialog.dismiss()})
  await click('#share-create')
  assert.match(warning,/without your privacy masks/)
  assert.ok(!(await data()).links.review)
  await page.selectOption('#share-source',{index:0})
  const reviewLink = await createLink()
  assert.equal(await videoHash(approvedLink),prior.sha256)
  assert.notEqual(await videoHash(reviewLink),prior.sha256)
  await click('#share .close')
  page.once('dialog',dialog=>dialog.accept())
  await click('#approve')
  await page.waitForFunction(()=>document.querySelector('#approve').textContent==='Approved')
  assert.equal((await data()).approval.take,result.take)
  const path = id=>'web/.local/takes/'+id+'/'
  const report = JSON.parse(await readFile(path(result.take)+'report.json','utf8'))
  assert.deepEqual(report.plan,plan)
  assert.equal(report.source.sha256,prior.sha256)
  assert.equal(report.audio,false)
  assert.equal(await videoHash(approvedLink),report.output.sha256)
  assert.equal(await videoHash(reviewLink),report.output.sha256)
  assert.equal((await fetch(initialStream)).status,404)
  console.log('Original link warning, independent review video and explicit approved link replacement passed')
  assert.ok(!JSON.stringify(report).includes(prior.take))
  const pixels = async (id,sha)=>{
    const file = path(id)+'movie.mp4'
    assert.equal(createHash('sha256').update(await readFile(file)).digest('hex'),sha)
    return execFileSync(process.env.ITSADEMO_FFMPEG || 'ffmpeg',['-v','error','-i',file,
      '-vf','crop=2:2:230:30,format=gray','-f','rawvideo','pipe:1'],{windowsHide:true})
  }
  const before = await pixels(prior.take,prior.sha256)
  const after = await pixels(result.take,report.output.sha256)
  assert.equal(after.length,4*plan.frames)
  assert.equal(before.length,after.length)
  for (let i=0;i<plan.frames;i++) {
    if (i>=4 && i<=12) {
      assert.ok(before[4*i]>140,'Expected light source frame '+i)
      assert.ok(after[4*i]<45,'Expected dark mask at frame '+i)
    } else assert.ok(Math.abs(before[4*i]-after[4*i])<15,'Unexpected change at frame '+i)
  }
  console.log('Verified output pixels across all frames, original integrity, independent approval, review and reload passed')
  await click('#review .close')
  await click('#assemble')
  const addClip = async (index,title)=>{
    await page.selectOption('#cut-source',{index})
    await click('#cut-add')
    await page.waitForSelector('#cut-render:enabled')
    await page.fill('#cut-title',title)
  }
  await addClip(0,'Open the gallery')
  assert.equal((await data()).assembly[0].take,result.take)
  await page.fill('#cut-last','24')
  await page.press('#cut-last','Tab')
  await addClip(1,'Choose a project')
  assert.ok(await page.isVisible('#cut-warning'))
  page.once('dialog',dialog=>dialog.dismiss())
  await click('#cut-render')
  assert.ok(await page.isVisible('#assembly'))
  await click('#cut-remove')
  await page.waitForSelector('#cut-render:enabled')
  await addClip(0,'Browse the projects')
  await page.fill('#cut-first','25')
  await page.press('#cut-first','Tab')
  await page.waitForFunction(()=>document.querySelector('#cut-video').readyState>=2)
  await screenshot('assembly')
  await click('#cut-render')
  await page.waitForSelector('#inspect-run:visible,#capture-alert:visible',{timeout:40000})
  assert.equal(await page.textContent('#capture-label'),'Assembly saved',await page.innerText('#capture'))
  const assembly=(await data()).versions[0].runs.at(-1)
  const assembledReport=JSON.parse(await readFile(path(assembly.take)+'report.json','utf8'))
  const assembled=await pixels(assembly.take,assembledReport.output.sha256)
  assert.equal(assembled.length,after.length)
  for (let i=4;i<=12;i++) assert.ok(assembled[4*i]<45)
  assert.deepEqual(errors,[])
  console.log('Original warning and permanent masks preserved through assembly passed')
} finally {
  await browser.close()
  server.close()
}
