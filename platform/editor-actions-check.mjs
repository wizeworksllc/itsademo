import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {chromium} from 'playwright'
import {blank,step} from '../web/public/model.mjs'
import {endpoint} from './private-channel.mjs'
import {privateStart} from './private-start.mjs'
import {livePage} from './live-sites.mjs'

const browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
try{
 const origin='https://app.example',live={origins:[origin]},url=origin+'/'
 const page=await browser.newPage()
 await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:`
  <input type="password" id="pass">
  <button data-testid="start" onclick="document.getElementById('pass').remove()">Start</button>
  <select id="menu"><option>Red</option><option disabled>Unavailable</option><option value="internal">Blue</option></select>
  <input id="otp" autocomplete="one-time-code" hidden>
  <input type="file">
  <input type="search" name="query">
  <div id="status">Ready</div><div style="height:2500px"></div>`}))
 const guard=await livePage(page.context(),page,live,()=>assert.fail(),{documents:0})
 const client=await endpoint(),revision=randomUUID(),secret=randomUUID()
 const request={controller:client.publicKey,draft:{...blank(),url},revision,live}
 let channel,count=0,lastScreen,unchanged=false,idleFrames=0
 const stop=Error('Finished')
 const point=async selector=>{
  const {x,y}=await page.locator(selector).boundingBox()
  return {x:Math.round(x+5),y:Math.round(y+5)}
 }
 async function exchange(packet){
  assert.ok(!packet.done)
  channel??=await client.connect(packet.key,revision,'input')
  if(packet.repeat){
   assert.equal(packet.screen,undefined)
   assert.equal(packet.repeat,lastScreen)
   assert.ok(packet.hold>0)
   unchanged=true
   await page.evaluate(()=>{document.body.style.background='red'})
   return {inputs:[],fast:true}
  }
  lastScreen=packet.screen.seq
  const frame=await channel.open(packet.screen)
  if(count===18){
   assert.equal(frame.ack,17)
   if(unchanged)throw stop
   assert.ok(++idleFrames<12,'Static screen should reuse the previous image')
   return {inputs:[],fast:true}
  }
  const {result,epoch,ack}=frame
  assert.equal(ack,count)
  assert.ok(!JSON.stringify(result??{}).includes(secret))
  const send=async a=>({inputs:[await channel.seal([{epoch,...a}])]})
  const pick=async selector=>send({type:'studio',op:'pick',...await point(selector)})
  const run=(item,picked=false)=>send({type:'studio',op:'run',item,picked})
  switch(count++){
   case 0:return send({type:'studio',op:'privatePick',...await point('#pass')})
   case 1:
    assert.ok(result.field)
    assert.ok(frame.boxes.length>=4)
    assert.ok(frame.boxes.every(box=>box.length===4&&box.every(Number.isInteger)))
    assert.equal(frame.focus.kind,'Password')
    return send({type:'text',field:frame.focus.id,value:secret})
   case 2:
    assert.equal(await page.inputValue('#pass'),secret)
    assert.equal(result,undefined)
    return pick('button')
   case 3:
    assert.match(result.error,/private sign-in/)
    return run(step('type','#pass','css','wrong'))
   case 4:
    assert.match(result.error,/private sign-in/)
    assert.equal(await page.inputValue('#pass'),secret)
    return send({type:'click',...await point('button')})
   case 5:return pick('#menu')
   case 6:
    assert.deepEqual(result.choices,['Red','Blue'])
    assert.deepEqual(result.target,{kind:'select',by:'css',value:'#menu'})
    return run(step('select','#menu','css','Blue'),true)
   case 7:
    assert.ok(result.ok)
    assert.equal(await page.inputValue('#menu'),'internal')
    return pick('button')
   case 8:
    assert.equal(result.target.by,'testId')
    await page.locator('button').evaluate(el=>el.replaceWith(el.cloneNode(true)))
    return run(step('click','start','testId'),true)
   case 9:
    assert.match(result.error,/changed/)
    return send({type:'studio',op:'run',epoch:epoch-1,item:step('select','#menu','css','Red')})
   case 10:
    assert.match(frame.notice,/changed/)
    assert.equal(await page.inputValue('#menu'),'internal')
    return run(step('assert','Ready','text'))
   case 11:
    assert.ok(result.ok)
    return pick('input[type=file]')
   case 12:
    assert.ok(result.error)
    return pick('[name=query]')
   case 13:
    assert.equal(result.target.value,'input[name="query"]')
    await page.locator('#otp').evaluate(el=>el.hidden=false)
    return run(step('type',result.target.value,'css','example'),true)
   case 14:
    assert.match(result.error,/private sign-in/)
    assert.equal(await page.inputValue('[name=query]'),'')
    return send({type:'studio',op:'privatePick',...await point('button')})
   case 15:
    assert.ok(result.box)
    await page.locator('button').evaluate(el=>el.replaceWith(el.cloneNode(true)))
    return send({type:'studio',op:'privateClick'})
   case 16:
    assert.match(result.error,/changed/)
    return send({type:'wheel',x:100,y:100,delta:500})
   case 17:
    assert.ok(await page.evaluate(()=>scrollY>0))
    return {inputs:[],fast:true}
  }
 }
 await assert.rejects(privateStart(page,request,exchange,guard),e=>e===stop)
 assert.equal(count,18)
 assert.ok(unchanged)
 console.log('Private sign-in, sensitive fields, menus, stale targets, scrolling and idle frame suppression passed.')
}finally{await browser.close()}
