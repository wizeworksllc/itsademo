import {setTimeout as wait} from 'node:timers/promises'
import {blank,readEditable,toScenario} from '../web/public/model.mjs'
import {locate} from '../src/locator.js'

// Resolve just one Studio action. No navigation, scripts or recorder UI.
function compile(item) {
  const draft=blank()
  draft.url='https://example.org/'
  draft.scenes[0].steps=[item]
  const command=toScenario(readEditable(draft)).scenes[0].steps.at(-1)
  if (command.target?.css && />>|^(?:\w+=|\/\/)/.test(command.target.css)) throw Error()
  return command
}

// Never copy field contents, link destinations or page text into a locator.
// Prefer a unique test hook, then an ID, then a structural selector.
function describe(el) {
  if (!el || el.matches('iframe,html,body,object,embed,input[type=file],input[type=password],:disabled')) return null
  const kind=el.matches('select')?'select':el.matches('textarea,input:is([type=text],[type=search],[type=number],[type=url],[type=tel],[type=email],:not([type])),[contenteditable=true]')?'type':'click'
  if (kind==='type' && /pass(word|code)?|secret|credential|token|one.time|otp|username|login|cc-|cvc|cvv|pin\b/i.test([el.name,el.id,el.autocomplete].join(' '))) return null
  const stable=s=>/^[a-zA-Z_][\w-]{0,55}$/.test(s||'') && !/[\da-f]{12}/i.test(s)
  const unique=s=>document.querySelectorAll(s).length===1
  const test=el.getAttribute('data-testid')
  if (stable(test) && unique('[data-testid="'+test+'"]')) return {kind,by:'testId',value:test}
  if (stable(el.id) && unique('#'+el.id)) return {kind,by:'css',value:'#'+el.id}
  if (el.matches('input,select,textarea,button') && stable(el.name)) {
    const value=el.localName+'[name="'+el.name+'"]'
    if (unique(value)) return {kind,by:'css',value}
  }
  let path=[]
  for (let node=el;node;node=node.parentElement) {
    if (stable(node.id) && unique('#'+node.id)) {path.unshift('#'+node.id);break}
    const tag=node.localName
    if (!/^[a-z][a-z0-9-]*$/.test(tag)) return null
    const siblings=node.parentElement?[...node.parentElement.children].filter(n=>n.localName===tag):[]
    path.unshift(siblings.length>1?tag+':nth-of-type('+(siblings.indexOf(node)+1)+')':tag)
  }
  const value=path.join(' > ')
  return value.length<=512 && document.querySelector(value)===el?{kind,by:'css',value}:null
}

// Only rectangles cross the encrypted preview, so pointing at a control
// needs no round trip and never triggers hover handlers on the live site.
export async function controlBoxes(page) {
  return page.evaluate(()=>{
    const boxes=[]
    for(const node of document.querySelectorAll('a,button,input,textarea,select,[role=button],[role=link],[contenteditable=true]')){
      if(node.matches(':disabled'))continue
      const {x,y,width,height}=node.getBoundingClientRect()
      if(width<2||height<2||x>=innerWidth||y>=innerHeight||x+width<0||y+height<0)continue
      const hit=document.elementFromPoint(Math.min(innerWidth-1,Math.max(0,x+width/2)),Math.min(innerHeight-1,Math.max(0,y+height/2)))
      if(hit&&node.contains(hit))boxes.push([x,y,width,height].map(Math.round))
      if(boxes.length===100)break
    }
    return boxes
  }).catch(()=>[])
}

// Display only enabled option labels for the specific menu the user picked.
// Never send option values, the selected index or unbounded lists.
function menuLabels(el){
  if(el.multiple||el.options.length>100)return
  const labels=[...el.options].filter(o=>!o.matches(':disabled,[hidden]')&&!o.closest('optgroup[hidden]')).map(o=>o.label).filter(Boolean)
  if(labels.length && JSON.stringify(labels).length<=1800 && new Set(labels).size===labels.length)return labels
}

export function previewActions(page,safe) {
  let picked
  let privatePoint
  const unavailable={error:'Choose the main page after private sign-in. Check for password or verification fields.'}
  return async action=>{
    const {epoch}=action
    const privateAction=['privatePick','privateClick'].includes(action.op)
    if (!privateAction && !await safe(epoch).catch(()=>false)) return unavailable
    const old=picked
    const point=privatePoint
    privatePoint=null
    picked=null
    let el
    try {
      if(action.op==='privateClick'){
        if(!old||!point||epoch!==point.epoch||!await old.evaluate((node,p)=>document.elementFromPoint(p.x,p.y)===node,point))
          return {error:'The page changed. Choose the control again.'}
        await page.mouse.click(point.x,point.y)
        return {ok:true}
      }
      if (action.op==='pick'||action.op==='privatePick') {
        const {x,y}=action,{width,height}=page.viewportSize()
        if (![x,y].every(Number.isInteger)||x<0||x>=width||y<0||y>=height) throw Error()
        if(privateAction){
          el=await page.evaluateHandle(({x,y})=>document.elementFromPoint(x,y),{x,y})
          const field=await el.evaluate(node=>node?.matches('textarea,[contenteditable=true],input:is(:not([type]),[type=text],[type=tel],[type=email],[type=password],[type=url],[type=number],[type=search])')&&!node.matches(':disabled,[readonly]'))
          if(field){
            await el.focus()
            return {field:true}
          }
          const box=await el.boundingBox()
          picked=el
          privatePoint={x,y,epoch}
          return {box}
        }
        el=await page.evaluateHandle(({x,y})=>{
          const hit=document.elementFromPoint(x,y)
          return hit?.closest('button,input,textarea,a,select,[role=button],[role=link],[contenteditable=true]')||hit?.closest('label')?.control||hit
        },{x,y})
        const target=await el.evaluate(describe)
        if (!target || !await safe(epoch)) return {error:'Choose a visible, non-sensitive element in the main page.'}
        const box=await el.boundingBox()
        const choices=target.kind==='select'?await el.evaluate(menuLabels):undefined
        picked=el
        return {target,box,choices}
      }
      if (action.op!=='run') throw Error()
      const cmd=compile(action.item)
      if (cmd.action==='wide') return {ok:true}
      if (cmd.action==='pause') {
        if (cmd.duration>10000) return {error:'Use a wait of 10 seconds or less in live preview.'}
        await wait(cmd.duration)
        return {ok:true}
      }
      const options={timeout:3500}
      const locator=locate(page,cmd.target)
      await locator.waitFor({...options,state:'visible'})
      el=await locator.elementHandle(options)
      if (action.picked && (!old || !await el.evaluate((node,was)=>node===was,old)))
        return {error:'The element changed. Pick it again.'}
      const info=await el.evaluate(describe)
      if (!info || (['type','select'].includes(cmd.action) && info.kind!==cmd.action))
        return {error:'Check the control type. Sign-in and sensitive fields are excluded.'}
      await el.scrollIntoViewIfNeeded(options)
      const box=await el.boundingBox()
      if (!await safe(epoch)) return unavailable
      // Keep the exact checked node even if the site re-renders.
      if (cmd.action==='click') await el.click(options)
      if (cmd.action==='type') await el.fill(cmd.text,options)
      if (cmd.action==='select') await el.selectOption({label:cmd.label},options)
      if (cmd.action==='hover') await el.hover(options)
      return {ok:true,box}
    } catch {
      return {error:'Could not run this action. Check the target, page and option label.'}
    } finally {
      await old?.dispose().catch(()=>{})
      if (el!==picked) await el?.dispose().catch(()=>{})
    }
  }
}
