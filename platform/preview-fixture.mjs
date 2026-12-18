// Disposable test controller for the real Workspace panel. Only the standalone
// public SauceDemo fixture below visits a live site.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'

export async function previewFixture(browser,{id,revision,site,provider,relay,clean,timeout=15000}) {
  const phone=await browser.newPage({viewport:{width:390,height:844},hasTouch:true})
  phone.setDefaultTimeout(timeout)
  const html=await readFile(new URL('./desk.html',import.meta.url),'utf8')
  const css=(await Promise.all(['../web/public/base.css','./desk.css'].map(path=>readFile(new URL(path,import.meta.url),'utf8')))).join('\n')
  await phone.route('**/*',async route=>{
    const path=new URL(route.request().url()).pathname
    if (path==='/') return route.fulfill({contentType:'text/html',body:
      '<style>'+css+'</style>'+html.match(/<dialog id="private-panel"[\s\S]*?<\/dialog>/)[0]})
    if (['/private-panel.mjs','/private-channel.mjs'].includes(path))
      return route.fulfill({contentType:'text/javascript',body:await readFile(new URL('.'+path,import.meta.url))})
    return route.abort()
  })
  await phone.exposeFunction('post',async(path,data)=>{
    assert.equal(path,'jobs/'+id+'/control')
    clean(JSON.stringify(data))
    return relay.poll(null,id,data)
  })
  await phone.goto('https://workspace.example/')
  const controller=await phone.evaluate(async({id,revision,site,provider})=>{
    const {endpoint}=await import('/private-channel.mjs')
    const {privatePanel}=await import('/private-panel.mjs')
    const tab=await endpoint()
    window.finished=privatePanel(window.post,{id,revision},tab,site,provider)
    return tab.publicKey
  },{id,revision,site,provider})
  return {phone,controller}
}

export async function storeLogin(browser,phone,training=false) {
  // Use the public sample values displayed by the demo itself. Never accept
  // a user account or reuse a browser profile for this test.
  const page=await browser.newPage({viewport:{width:1440,height:810}})
  const root='https://www.saucedemo.com/'
  await page.goto(root)
  await page.waitForSelector('#login_credentials')
  assert.equal(page.url(),root)
  const samples=await Promise.all(['#login_credentials','.login_password'].map(async selector=>
    (await page.innerText(selector)).split('\n')[1]?.trim()))
  const reference=training?await page.screenshot():null
  await page.close()
  assert.ok(samples[0]==='standard_user' && /^[a-z_]{5,50}$/.test(samples[1]??''),'Unexpected public sample account')
  const screen=phone.locator('#private-screen')
  const tap=async y=>{
    const {width,height}=await screen.boundingBox()
    await screen.tap({position:{x:width/2,y:height*y/810}})
  }
  if (!training && await phone.isVisible('#private-home')) {
    await phone.click('#private-home')
    await phone.waitForSelector('#private-home',{state:'hidden'})
  }
  await phone.waitForSelector('#private-check:enabled')
  // Compare the unfilled training form with every decoded frame. Never
  // save the private preview or sample a screen after entering login data.
  const form=training?execFileSync(process.env.ITSADEMO_FFMPEG || 'ffmpeg',
    ['-v','error','-i','pipe:0','-vf','scale=64:36','-pix_fmt','rgb24','-f','rawvideo','pipe:1'],
    {input:reference,windowsHide:true}):await screen.evaluate(canvas=>{
    const sample=document.createElement('canvas')
    sample.width=64
    sample.height=36
    const ctx=sample.getContext('2d')
    ctx.imageSmoothingQuality='high'
    ctx.drawImage(canvas,0,0,64,36)
    return Array.from(ctx.getImageData(0,0,64,36).data).filter((_,i)=>i%4!==3)
  })
  if (!training) for (const [index,value] of samples.entries()) {
    if (!index) {
      await tap(174)
      await phone.waitForSelector('#private-text:focus')
      await phone.tap('#private-zoom')
      await phone.tap('[data-key=Tab]')
      await phone.getByText('Password field selected',{exact:true}).waitFor()
      await phone.tap('[data-key="Shift+Tab"]')
      await phone.getByText('Username field selected',{exact:true}).waitFor()
      await phone.tap('#private-zoom')
    } else await phone.tap('[data-key=Tab]')
    await phone.getByText((index?'Password':'Username')+' field selected',{exact:true}).waitFor()
    const ring=await phone.locator('#private-ring').boundingBox(),area=await screen.boundingBox()
    assert.ok(ring && ring.x<area.x+area.width/2 && ring.x+ring.width>area.x+area.width/2)
    const y=area.y+area.height*(index?225:174)/810
    assert.ok(ring.y<=y && ring.y+ring.height>=y)
    assert.equal(await phone.evaluate(()=>document.querySelector('#private-panel').scrollWidth<=document.querySelector('#private-panel').clientWidth),true)
    await phone.fill('#private-text',value)
    await phone.tap('#private-send')
    await phone.waitForSelector('#private-send:enabled')
    assert.equal(await phone.inputValue('#private-text'),'')
  }
  if (!training) await phone.tap('[data-key=Enter]')
  await phone.waitForSelector('#private-home:visible')
  console.log('Checking the protected start.')
  return (movie,metadata)=>{
    for (const sample of samples)
      assert.ok(!movie.includes(sample) && !metadata.includes(sample),'Sample sign-in data found in output.')
    const pixels=execFileSync(process.env.ITSADEMO_FFMPEG || 'ffmpeg',
      ['-v','error','-i','pipe:0','-vf','scale=64:36','-pix_fmt','rgb24','-f','rawvideo','pipe:1'],
      {input:movie,windowsHide:true,maxBuffer:32*1024*1024})
    assert.ok(pixels.length && pixels.length%form.length===0)
    for (let offset=0;offset<pixels.length;offset+=form.length) {
      let distance=0
      for (let i=0;i<form.length;i++) distance+=Math.abs(form[i]-pixels[offset+i])
      assert.ok(distance/form.length>8,'Possible login screen in frame '+offset/form.length)
    }
    console.log('Compared',pixels.length/form.length,'decoded frames against the public sign-in form.')
    return pixels.length/form.length
  }
}
