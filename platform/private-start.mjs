import { randomUUID } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { endpoint,encode } from './private-channel.mjs'
import { checkSite } from './site-copy.mjs'

const credentials=['[type=password]','[autocomplete~=one-time-code]','[autocomplete~=username]',
  '[autocomplete~=current-password]','[autocomplete~=new-password]'].map(s=>'input'+s+':visible').join(',')
const editable='input:focus:not([readonly]):not([disabled]),textarea:focus:not([readonly]),[contenteditable=true]:focus'
const keys=['Tab','Enter','Backspace','ArrowDown','ArrowUp','ArrowLeft','ArrowRight']

// This runs before the video recorder is constructed. Never persist browser
// state, write a screenshot file, or include command contents in diagnostics.
export async function privateStart(page,request,exchange) {
  const session=await endpoint()
  const channel=await session.connect(request.controller,request.revision,'screen')
  const url=new URL(request.draft.url).href
  const {width,height}=page.viewportSize()
  const end=Date.now()+180000
  let token=null,notice='',ack=0
  page.on('framenavigated',frame=>{if (frame===page.mainFrame()) token=null})
  const safeStart=async()=>{
    for (const frame of page.frames()) if (await frame.locator(credentials).count()) return false
    return page.url()===url
  }
  const load=async()=>{
    token=null
    const response=await page.goto(url,{waitUntil:'domcontentloaded',timeout:20000})
    await wait(500)
    return response?.ok()
  }
  await load()
  while (Date.now()<end) {
    if (token && !await safeStart()) token=null
    const ready=token
    const jpeg=await page.screenshot({type:'jpeg',quality:52,timeout:4000})
    checkSite(jpeg.length<570000)
    if (ready!==token) continue
    const screen=await channel.seal({jpeg:encode(jpeg),ready,notice,ack,seconds:Math.ceil((end-Date.now())/1000)})
    const {inputs}=await exchange({key:session.publicKey,screen})
    for (const message of inputs) {
      const actions=await channel.open(message)
      ack=message.seq
      checkSite(Array.isArray(actions) && actions.length<=32)
      for (const action of actions) {
        checkSite(Date.now()<end)
        notice=''
        if (action.type==='resume') {
          checkSite(await safeStart() && token && action.token===token)
          await exchange({done:true})
          // Revalidate the same document immediately before the first frame.
          return async (current,start)=>{
            checkSite(current===page && new URL(start).href===url && await safeStart() && token===action.token)
          }
        }
        if (action.type==='back') {token=null;continue}
        checkSite(!token)
        if (action.type==='check') {
          if (await load() && await safeStart()) token=randomUUID()
          else notice='The starting page redirected or still shows a sign-in field. Finish signing in and check again.'
        } else if (action.type==='click') {
          const {x,y}=action
          checkSite(Number.isInteger(x) && Number.isInteger(y) && x>=0 && x<width && y>=0 && y<height)
          await page.mouse.click(x,y)
        } else if (action.type==='text') {
          checkSite(typeof action.value==='string' && action.value.length<=1024)
          if (await page.locator(editable).count()) await page.keyboard.insertText(action.value)
          else notice='Select a text field in the preview first.'
        } else if (action.type==='key' && keys.includes(action.key)) await page.keyboard.press(action.key)
        else if (action.type==='scroll' && [-1,1].includes(action.direction))
          await page.mouse.wheel(0,action.direction*320)
        else checkSite(false)
      }
    }
    // Leave room for site traffic under the existing 96 MiB pipe limit.
    await wait(Math.max(350,Math.ceil(screen.box.length/350)))
  }
  throw Error('Sign-in timed out.')
}
