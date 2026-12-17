import { randomUUID } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { endpoint } from './private-channel.mjs'
import { checkSite } from './site-copy.mjs'
import { toScenario } from '../web/public/model.mjs'
import { locate } from '../src/locator.js'
import { controlBoxes,previewActions } from './preview-actions.mjs'

const credentials=['[type=password]','[autocomplete~=one-time-code]','[autocomplete~=username]',
  '[autocomplete~=current-password]','[autocomplete~=new-password]'].map(s=>'input'+s+':visible').join(',')
const keys=['Tab','Shift+Tab','Enter','Backspace','ArrowDown','ArrowUp','ArrowLeft','ArrowRight']

// The selected element stays in this browser. Only an opaque selection ID,
// a fixed category and geometry travel inside the encrypted preview.
async function selection(tab,epoch,previous) {
  let element,keep=false
  try {
    element=await tab.$(':focus')
    if (!element) return
    const box=await element.boundingBox()
    if (!box || box.width<=0 || box.height<=0) return
    const kind=await element.evaluate(el=>{
      if (el.matches(':disabled,[readonly]')) return 'Control'
      if (el.matches('textarea,[contenteditable=true]')) return 'Text'
      if (!el.matches('input') || !['text','password','email','tel','number','search','url'].includes(el.type)) return 'Control'
      if (el.type==='password') return 'Password'
      if (el.autocomplete==='one-time-code') return 'Code'
      if (el.type==='email') return 'Email'
      if (/user.?name|login/i.test([el.autocomplete,el.name,el.id,el.placeholder].join(' '))) return 'Username'
      return 'Text'
    })
    const same=previous && previous.epoch===epoch && previous.kind===kind &&
      await element.evaluate((el,last)=>el===last,previous.element).catch(()=>false)
    keep=true
    return {element,epoch,kind,box,id:same?previous.id:randomUUID()}
  } finally {
    if (!keep) await element?.dispose().catch(()=>{})
    await previous?.element.dispose().catch(()=>{})
  }
}

// This runs before the video recorder is constructed. Never persist browser
// state, write a screenshot file, or include command contents in diagnostics.
export async function privateStart(page,request,exchange,guard,prepare) {
  const session=await endpoint()
  const channel=await session.connect(request.controller,request.revision,'screen')
  const url=new URL(request.draft.url).href
  const site=new URL(url).origin,provider=request.live?.signin?.[0]
  const end=Date.now()+180000
  // A client-side route can work after sign-in but fail on a full reload.
  // Only keep it when the first scripted assertion can verify it in place.
  const first=toScenario(request.draft).scenes[0].steps.find(step=>!['navigate','narrate','caption'].includes(step.action))
  const marker=first?.action==='assert'?locate(page,first.target):null
  let token=null,approvedEpoch,notice='',ack=0,documentOK=false,selected
  let editing=false,result,missedScreens=0
  // At most ~66 MiB of preview traffic over three minutes, leaving room
  // for site requests in the 96 MiB pipe. Bursts can spend idle credit.
  let previous,fast=false,credit=4*1024**2,budgetAt=Date.now()
  const editorAction=previewActions(page,async epoch=>{
    if (provider || !documentOK || guard.current().tab!==page) return false
    for (const frame of page.frames()) if (await frame.locator(credentials).count()) return false
    return documentOK && URL.parse(page.url())?.origin===site && guard.current().epoch===epoch
  })
  page.on('response',response=>{
    const req=response.request()
    if (req.isNavigationRequest() && req.frame()===page.mainFrame())
      documentOK=response.ok() && URL.parse(response.url())?.origin===site
  })
  const safeStart=async()=>{
    if (!documentOK || page.url()!==url) return false
    for (const frame of page.frames()) if (await frame.locator(credentials).count()) return false
    if (marker && !await marker.isVisible().catch(()=>false)) return false
    const {tab,visited}=guard.current()
    return tab===page && (!provider || visited) && documentOK && page.url()===url
  }
  const load=async(destination=url)=>{
    token=null
    await page.goto(destination,{waitUntil:'domcontentloaded',timeout:20000})
    await wait(500)
  }
  if (prepare) await prepare(page)
  else await load()
  while (Date.now()<end) {
    const {tab,epoch}=guard.current()
    if (token && (approvedEpoch!==epoch || !await safeStart())) {
      token=null
      notice='The first screen changed. Check the start page again.'
    }
    const origin=URL.parse(tab.url())?.origin
    if (tab!==page && tab.url()==='about:blank') {await wait(120);continue}
    checkSite(origin===site || (provider && origin===provider))
    const {width,height}=tab.viewportSize()
    const ready=token
    selected=await selection(tab,epoch,selected).catch(()=>undefined)
    const focus=!ready && selected && {kind:selected.kind,box:selected.box,id:selected.id}
    const boxes=editing?await controlBoxes(tab):undefined
    const jpeg=await tab.screenshot({type:'jpeg',quality:52,timeout:4000}).catch(error=>{
      if (tab!==page && tab.isClosed()) return null
      // Navigation can invalidate the compositor surface between selection
      // and capture. Sample the new document again, never repeat the input.
      if (!tab.isClosed() && /Unable to capture screenshot|Execution context was destroyed/.test(error.message)
          && ++missedScreens<=2) return wait(60).then(()=>null)
      throw error
    })
    if (!jpeg) continue
    missedScreens=0
    if (guard.current().epoch!==epoch) continue
    checkSite(jpeg.length<570000)
    const home=tab===page && origin===site && (page.url()!==site+'/' || !documentOK)
    const info={focus,ready,ack,origin,epoch,result,boxes,editor:!provider,popup:tab!==page,home,blocked:guard.blocked(),
      notice:notice || (home && !documentOK?'The site returned an error. Open the site home to sign in.':''),
      seconds:Math.ceil((end-Date.now())/1000)}
    const metadata=editing?JSON.stringify(info):null
    const unchanged=editing&&fast&&previous?.metadata===metadata&&jpeg.equals(previous.jpeg)
    const packet={key:session.publicKey}
    if(unchanged)packet.repeat=previous.seq
    else{
      packet.screen=await channel.seal({...info,jpeg:jpeg.toString('base64')})
      if(editing)previous={metadata,jpeg,seq:packet.screen.seq}
    }
    const size=(packet.screen?.box.length??0)+256
    const now=Date.now()
    credit=Math.min(4*1024**2,credit+350*(now-budgetAt))-size
    budgetAt=now
    // Negotiate with the relay before using lightweight, screen-free
    // exchanges. Acknowledgements and timer changes always get a full frame.
    if(editing)packet.hold=unchanged?180:20
    const reply=await exchange(packet)
    fast=reply.fast===true
    const {inputs}=reply
    for (const message of inputs) {
      const actions=await channel.open(message)
      ack=message.seq
      result=undefined
      checkSite(Array.isArray(actions) && actions.length<=32)
      for (const action of actions) {
        checkSite(Date.now()<end)
        notice=''
        if (action.epoch!==epoch || guard.current().epoch!==epoch) {
          checkSite(action.type!=='resume')
          notice='The page changed. Check the site and try again.'
          continue
        }
        if (action.type==='resume') {
          checkSite(!editing && await safeStart() && token && action.token===token && approvedEpoch===guard.current().epoch)
          guard.finishSignIn()
          await exchange({done:true})
          // Revalidate the same document immediately before the first frame.
          return async (current,start)=>{
            checkSite(current===page && new URL(start).href===url && await safeStart() &&
              token===action.token && approvedEpoch===guard.current().epoch)
          }
        }
        if (action.type==='back') {token=null;continue}
        checkSite(!token)
        if (action.type==='studio') {
          checkSite(actions.length===1 && !provider)
          editing=true
          if (action.op==='init') result={ok:true}
          else if (action.op==='reset') {await load();result={ok:true}}
          else result=await editorAction(action)
        } else if (action.type==='closePopup' && tab!==page) {
          await tab.close()
        } else if (action.type==='home' && home) {
          await load(site+'/')
        } else if (action.type==='check' && !editing) {
          if (tab!==page || origin!==site) notice='Finish sign-in and return to the app first.'
          else if (provider && !guard.current().visited) notice='Choose Microsoft in the app before checking the start page.'
          else {
            if (!marker || page.url()!==url) await load()
            const checked=guard.current().epoch
            if (await safeStart() && checked===guard.current().epoch) {
              token=randomUUID()
              approvedEpoch=checked
            } else if (!documentOK) notice='The site returned an error. Open the site home to sign in.'
            else if (page.url()!==url || await page.locator(credentials).count())
              notice='The starting page redirected or still shows a sign-in field. Finish signing in and check again.'
            else notice='The first screen is missing the expected content. Check your first step and try again.'
          }
        } else if (action.type==='click') {
          const {x,y}=action
          checkSite(Number.isInteger(x) && Number.isInteger(y) && x>=0 && x<width && y>=0 && y<height)
          await tab.mouse.click(x,y)
        } else if (action.type==='text') {
          checkSite(typeof action.value==='string' && action.value.length<=1024)
          checkSite(!provider || origin===provider)
          // Bind text to the focused element in the displayed document. A
          // navigation must never retarget queued text to a different site.
          if (!selected || selected.kind==='Control' || action.field!==selected.id ||
              !await selected.element.evaluate(el=>el.matches(':focus')).catch(()=>false) ||
              guard.current().epoch!==epoch) {
            notice='The selected field changed. Select it again before sending text.'
            continue
          }
          try {
            await selected.element.fill(action.value,{timeout:2000})
            notice='Text sent. Choose the next field or sign in on the page above.'
          } catch {notice='Could not enter text. Check the site and select the field again.'}
        } else if (action.type==='key' && keys.includes(action.key)) await tab.keyboard.press(action.key)
        else if (editing && action.type==='wheel' && Number.isInteger(action.delta) && Math.abs(action.delta)<=810 &&
                 Number.isInteger(action.x)&&Number.isInteger(action.y)&&action.x>=0&&action.x<width&&action.y>=0&&action.y<height){
          await tab.mouse.move(action.x,action.y)
          await tab.mouse.wheel(0,action.delta)
        } else if (action.type==='scroll' && [-1,1].includes(action.direction))
          await tab.mouse.wheel(0,action.direction*320)
        else checkSite(false)
      }
    }
    if(credit<0)await wait(Math.ceil(-credit/350))
    else if(!fast&&(!editing||!inputs.length))await wait(Math.max(350,Math.ceil(size/350)))
  }
  throw Error('Sign-in timed out.')
}
