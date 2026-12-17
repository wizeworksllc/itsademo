import {chromium} from 'playwright'
import {dirname,resolve} from 'node:path'
import {pathToFileURL,fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {readFileSync as read} from 'node:fs'
const dir=resolve(dirname(fileURLToPath(import.meta.url)),'../../platform/.local/studio-journey')
const url=pathToFileURL(dir+'/Studio.html').href
const b=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
try{
 const p=await b.newPage()
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
 p.setDefaultTimeout(4000)
 await p.goto(url)
 assert.deepEqual(errors,[])
 await p.evaluate(()=>document.fonts.ready)
 const click=name=>p.locator('[data-do="'+name+'"]').first().click()
 const jump=name=>p.selectOption('#jump',name)
 for(const [mode,width,height] of [['desktop',1440,950],['mobile',390,844],['small',320,720],['medium',850,800]]){
  await p.setViewportSize({width,height})
  for(const page of ['login','home','signin','steps','plan','record','video','email','library','downloaded','script','complete','once','live']){
   await jump(({downloaded:'video',script:'home',complete:'steps'})[page]||page)
   if(page==='steps')await click('doStep')
   if(page==='live')while(await p.locator('.spot').count())await p.locator('.spot').click()
   if(page==='script')await click('import')
   if(page==='complete')while(await p.locator('.spot').count())await p.locator('.spot').click()
   if(page==='downloaded')await Promise.all([p.waitForEvent('download'),p.locator('a[download]').click()])
   if(page==='record')await p.evaluate(()=>clearInterval(timer))
   await p.evaluate(async()=>{await document.fonts.ready;await Promise.all(Array.from(document.images,x=>x.decode()))})
   const w=await p.evaluate(()=>[document.documentElement.scrollWidth,document.documentElement.scrollHeight])
   if(w[0]>width)errors.push([mode,page,w])
   if(mode==='small'||mode==='medium')continue
   await p.screenshot({path:dir+'/'+mode+'-'+page+'.png',fullPage:true,style:'#dock{display:none}body{padding-bottom:0}.entry{min-height:100vh}'})
   console.log(mode,page,w.join('x'))
  }
 }
 assert.deepEqual(errors,[])
 for(const [k,width,height] of [['forma',1366,850],['store',390,844]]){
  await p.setViewportSize({width,height})
  await jump('login')
  await click('enter')
  await click('sample-'+k)
  if(k==='store')await click('signed')
  while(await p.locator('.spot').count())await p.locator('.spot').click()
  await click('plan')
  await click('start')
  await click('library')
  await click('record')
  await p.locator('video').waitFor({timeout:14000})
  await click('seek-1')
  await p.waitForFunction(()=>document.querySelector('video').currentTime>2.5)
  const [file]=await Promise.all([p.waitForEvent('download'),p.locator('a[download]').click()])
  const bytes=read(await file.path())
  assert.equal(bytes.length,await p.evaluate(()=>atob(assets[key].url.split(',')[1]).length))
  await click('library')
  await click('email')
  await click('fromEmail')
  await click('enter')
  assert.ok(await p.locator('video').isVisible())
  console.log('Passed',k,file.suggestedFilename(),bytes.length)
 }
 await jump('home')
 await p.fill('#site','https://myapp.example')
 await click('open')
 assert.ok(await p.locator('#simulation').isVisible())
 await click('import');await click('useScript');await click('signed');await click('start');await click('cancel')
 assert.equal(await p.locator('#jump').inputValue(),'plan')
 await jump('once');await click('live')
 while(await p.locator('.spot').count())await p.locator('.spot').click()
 await click('finish')
 assert.ok(await p.locator('video').isVisible())
 console.log('Passed custom site simulation, script, cancellation and single take')
 assert.deepEqual(errors,[])
}finally{await b.close()}
