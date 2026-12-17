// Isolated world, top frame only, activated by an explicit toolbar action.
// Observe committed changes, never keystrokes, clipboard or input values.
if(!globalThis.itsaDemoRecorder){
  globalThis.itsaDemoRecorder=true
  let controller,session
  const control='button,a[href],input,textarea,select,[role=button],[role=link],[role=checkbox],[role=tab],[role=menuitem],[role=option],[contenteditable=true]'
  const visible=el=>el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden'
  function allowed(el){
    if(!el||!visible(el)||el.closest('[inert],:disabled,[aria-disabled=true],iframe,object,embed'))return false
    if([...document.querySelectorAll('input[type=password],input[autocomplete~=username],input[autocomplete~=one-time-code],input[autocomplete~=current-password],input[autocomplete~=new-password]')].some(visible))return false
    if(el.matches('input')&&!['text','search','button','submit','radio','checkbox'].includes(el.type))return false
    return !/pass(word|code)?|username|login|sign.?in|one.time|otp|credit|token|secret|auth|cc-|cvv|cvc|pin\b|payment|email/i.test(
      [el.id,el.getAttribute('name'),el.getAttribute('autocomplete'),el.getAttribute('aria-label')].join(' '))
  }
  function locate(el){
    // Use the same test-id and CSS locators as Studio and the CLI.
    const stable=s=>/^[a-zA-Z_][\w-]{0,55}$/.test(s||'')&&!/[\da-f]{12}/i.test(s)
    const unique=s=>document.querySelectorAll(s).length===1
    const test=el.getAttribute('data-testid')
    if(stable(test)&&unique('[data-testid="'+test+'"]'))return {by:'testId',value:test}
    const path=[]
    for(let node=el;node;node=node.parentElement){
      if(stable(node.id)&&unique('#'+node.id)){path.unshift('#'+node.id);break}
      const tag=node.localName
      if(!/^[a-z][\w-]*$/.test(tag))return
      const name=node.getAttribute('name')
      if(node===el&&stable(name)&&unique(tag+'[name="'+name+'"]')){path.unshift(tag+'[name="'+name+'"]');break}
      const siblings=node.parentElement?[...node.parentElement.children].filter(n=>n.localName===tag):[]
      path.unshift(siblings.length>1?tag+':nth-of-type('+(siblings.indexOf(node)+1)+')':tag)
    }
    const value=path.join(' > ')
    if(value.length<=512&&document.querySelector(value)===el)return {by:'css',value}
  }
  function stop(){
    controller?.abort()
    controller=null
    session=null
  }
  function start({id,op}){
    stop()
    controller=new AbortController()
    session=id
    const {signal}=controller
    const on=(name,fn)=>window.addEventListener(name,fn,{capture:true,signal})
    const send=(el,action,input='')=>{
      if(signal.aborted||!allowed(el))return
      const target=locate(el)
      if(!target)return
      chrome.runtime.sendMessage({op:'step',id,step:{...target,action,input}}).then(res=>{
        if(!signal.aborted&&(!res||res.error))stop()
      }).catch(()=>{if(!signal.aborted)stop()})
    }
    on('pagehide',stop)
    if(op==='picking'){
      const ring=document.createElement('div')
      ring.style.cssText='position:fixed;pointer-events:none;z-index:2147483647;border:2px solid #cf222e;background:#cf222e12;border-radius:4px;box-sizing:border-box;display:none'
      document.documentElement.append(ring)
      signal.addEventListener('abort',()=>ring.remove())
      on('pointermove',e=>{
        if(!e.isTrusted)return
        const el=e.target.closest(control)||e.target
        if(!allowed(el)){ring.style.display='none';return}
        const {x,y,width,height}=el.getBoundingClientRect()
        Object.assign(ring.style,{display:'block',left:x+'px',top:y+'px',width:width+'px',height:height+'px'})
      })
      const block=e=>{if(e.isTrusted){e.preventDefault();e.stopImmediatePropagation()}}
      for(const name of ['pointerdown','pointerup','mousedown','mouseup'])on(name,block)
      on('click',e=>{
        if(!e.isTrusted)return
        block(e)
        send(e.target.closest(control)||e.target,'assert')
      })
      return
    }
    on('click',e=>{
      if(!e.isTrusted||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return
      const el=e.target.closest(control)
      if(!el||el.matches('select,textarea,[contenteditable=true],input:not([type=checkbox],[type=radio],[type=submit],[type=button])'))return
      if(el.matches('a[href]')&&new URL(el.href,location.href).origin!==location.origin)return
      send(el,'click')
    })
    on('change',e=>{
      if(!e.isTrusted||!allowed(e.target))return
      const el=e.target
      if(el.matches('select:not([multiple])')){
        const label=el.selectedOptions[0]?.label
        if(label?.trim()&&label.length<=256)send(el,'select',label)
      }else if(el.matches('textarea,input')&&!['checkbox','radio','submit','button'].includes(el.type)){
        send(el,'type')
      }
    })
  }
  chrome.runtime.onMessage.addListener((m,s,respond)=>{
    if(s.id!==chrome.runtime.id||m.channel!=='target')return
    if(m.op==='detach'&&session===m.id)stop()
    else if(m.origin===location.origin&&['recording','picking'].includes(m.op))start(m)
    else return
    respond(true)
  })
}
