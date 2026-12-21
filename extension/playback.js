// Bundled with the extension. The application receives only the current
// declarative step, executed in Chrome's isolated world in the top frame.
function validPlan(plan,origin){
  const url=URL.parse(plan?.url)
  if(!url||url.origin!==origin||url.username||url.password||!['http:','https:'].includes(url.protocol)||
     typeof plan.reset!=='boolean'||(plan.video!==undefined&&typeof plan.video!=='boolean')||
     !Number.isInteger(plan.first)||plan.first<1||plan.first>6000||
     !Array.isArray(plan.steps)||!plan.steps.length||plan.first+plan.steps.length-1>6000)return false
  const text=(s,max)=>typeof s==='string'&&s.length<=max&&s.trim().length>0
  return plan.steps.every(s=>{
    if(s?.action==='signIn')return !s.input&&!s.value
    if(s?.action==='pause')return Number.isInteger(s.duration)&&s.duration>0&&s.duration<=600000
    if(s?.action==='wide')return true
    return ['assert','focus','highlight','click','hover','type','select'].includes(s?.action)&&
      ['css','testId','label','text','link','heading','button'].includes(s.by)&&text(s.value,512)&&
      (!['type','select'].includes(s.action)||text(s.input,2048))
  })
}

function applyInTab(origin,step,clean,unattended){
  if(location.origin!==origin||self!==top)return {error:'The linked site changed.'}
  if(document.readyState==='loading')return {waiting:true}
  const {action,by,input}=step
  const value=step.value.trim()
  const norm=s=>(s||'').replace(/\s+/g,' ').trim()
  const visible=el=>el.checkVisibility({visibilityProperty:true,opacityProperty:true})&&el.getClientRects().length>0
  const nodes=selector=>[...document.querySelectorAll(selector)]
  const blocked=()=>nodes('input[type=password],input[autocomplete~=one-time-code],input[autocomplete~=current-password],input[autocomplete~=new-password],input[autocomplete~=username]').some(visible)
  if(blocked())return {error:'Sign-in or verification is visible. Complete it privately before replaying.'}
  function name(el){
    const ids=el.getAttribute('aria-labelledby')
    const labelled=ids?.split(/\s+/).map(id=>document.getElementById(id)?.textContent).join(' ')
    return norm(labelled||el.getAttribute('aria-label')||el.innerText||el.getAttribute('alt')||el.title)
  }
  function find(){
    if(by==='css')return nodes(value)
    if(by==='testId')return nodes('[data-testid]').filter(el=>el.getAttribute('data-testid')===value)
    if(by==='label')return nodes('input,select,textarea,[contenteditable=true]').filter(el=>
      [...el.labels||[]].some(label=>norm(label.innerText)===norm(value))||
      (el.hasAttribute('aria-label')||el.hasAttribute('aria-labelledby'))&&name(el)===norm(value))
    if(by==='text'){
      const matches=nodes('body *:not(script,style,noscript)').filter(el=>norm(el.textContent)===norm(value)&&visible(el))
      return matches.filter(el=>!matches.some(other=>other!==el&&el.contains(other)))
    }
    const selector={button:'button,[role=button],input[type=button],input[type=submit]',
      link:'a[href],[role=link]',heading:'h1,h2,h3,h4,h5,h6,[role=heading]'}[by]
    return nodes(selector).filter(el=>name(el)===norm(value))
  }
  let matches
  try{matches=find().filter(visible)}catch{return {error:'Invalid target. Check the selector.'}}
  if(!matches.length)return {waiting:true}
  if(matches.length!==1)return {error:'More than one visible element matches this step.'}
  const el=matches[0]
  const field=el.closest('label')?.control||el
  if(el.closest('iframe,object,embed,[inert],[aria-disabled=true]')||
     field.matches('input[type=password],input[type=file],input[type=hidden]')||
     /pass(word|code)?|login|username|one.time|otp|token|secret|credit|cc-|cvv|cvc|pin\b|payment/i.test(
       [field.id,field.getAttribute('name'),field.getAttribute('autocomplete'),field.getAttribute('aria-label')].join(' ')))
    return {error:'Sensitive or unsupported control. Handle it manually.'}
  const ok={ok:true}
  if(action==='assert')return ok
  if(field.matches(':disabled'))return {waiting:true}
  el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'})
  const rect=el.getBoundingClientRect()
  const x=Math.max(0,rect.left/innerWidth),y=Math.max(0,rect.top/innerHeight)
  const w=Math.min(1,rect.right/innerWidth)-x,h=Math.min(1,rect.bottom/innerHeight)-y
  if(w>0&&h>0)ok.box=[x,y,w,h]
  if(action==='focus'||action==='highlight'){
    if(!clean)el.animate([{outline:'3px solid #cf222e'},{outline:'3px solid transparent'}],{duration:1000})
    return ok
  }
  const uncovered=box=>el.contains(document.elementFromPoint(
    Math.min(innerWidth-1,Math.max(0,box.left+box.width/2)),
    Math.min(innerHeight-1,Math.max(0,box.top+box.height/2))))
  if(!uncovered(rect))return {waiting:true}
  if(action==='click'){
    const link=el.closest('a[href]')
    const button=el.closest('button,input[type=submit],input[type=image]')||field
    // Also stop on common action buttons that submit through JavaScript.
    if(unattended&&/^(publish|post now|send|submit|delete|remove|disconnect|revoke|approve|allow|confirm|pay|buy|purchase|place order|transfer|invite|save changes|sign out)\b/i.test(name(el.closest('button,[role=button],a')||el)))
      return {error:'This action needs a supervised recording. Review it before continuing.'}
    if(unattended&&!link&&button.form&&['submit','image'].includes(button.type))
      return {error:'Submitting a form requires a supervised recording.'}
    if(link||button.form){
      const dest=link?.getAttribute('href')??button.getAttribute('formaction')??button.form.action
      const url=URL.parse(dest,document.baseURI)
      const destination=link?.target||button.formTarget||button.form?.target||document.querySelector('base[target]')?.target
      if(!url||!['https:','http:'].includes(url.protocol)||url.origin!==origin||url.username||url.password||
         link?.hasAttribute('download')||(destination&&destination!=='_self'))
        return {error:'Links and forms must stay in this tab on the linked site.'}
    }
    if(typeof el.click!=='function')return {error:'This control cannot be clicked.'}
    el.click()
  }else if(action==='hover'){
    for(const event of ['mouseover','mouseenter','mousemove'])
      el.dispatchEvent(new MouseEvent(event,{bubbles:event!=='mouseenter',clientX:rect.x+rect.width/2,clientY:rect.y+rect.height/2}))
  }else if(action==='type'||action==='select'){
    if(action==='type'&&!(el instanceof HTMLTextAreaElement||el instanceof HTMLInputElement&&['text','search','url','tel','number','email'].includes(el.type))||
       action==='select'&&(!(el instanceof HTMLSelectElement)||el.multiple)||el.readOnly)
      return {error:'The field type does not match this step.'}
    const originalType=el.type
    el.focus()
    const changed=()=>!el.isConnected||blocked()||document.activeElement!==el||el.type!==originalType||el.readOnly||el.matches(':disabled')
    if(changed())
      return {error:'The selected field changed.'}
    const notify=()=>{
      el.dispatchEvent(new Event('input',{bubbles:true,composed:true}))
      el.dispatchEvent(new Event('change',{bubbles:true}))
      return ok
    }
    if(action==='type'){
      el.value=input
      if(el.value!==input)return {error:'This field did not accept the supplied text.'}
      return notify()
    }
    const shown=o=>!o.closest('[hidden]')&&getComputedStyle(o).display!=='none'&&
      (!o.closest('optgroup')||getComputedStyle(o.parentElement).display!=='none')
    const choices=()=>[...el.options].filter(o=>o.label===input&&!o.matches(':disabled')&&shown(o))
    const options=choices()
    if(!options.length)return {waiting:true}
    if(options.length!==1)return {error:'More than one option matches this label.'}
    const option=options[0],previous=el.selectedIndex,expected=option.value
    const select=()=>{
      el.selectedIndex=option.index
      return notify()
    }
    if(el.size>1)return select()

    // Native popup windows aren't in the tab stream. Paint the visible labels
    // in the top layer, keeping focus and all interaction on the real select.
    const entries=[...el.options].filter(shown)
    const style=getComputedStyle(el),rtl=style.direction==='rtl'
    const font=Math.min(20,Math.max(14,parseFloat(style.fontSize)||14))
    const row=Math.round(font*2.25),gap=5
    const below=innerHeight-rect.bottom,above=rect.top
    const limit=Math.min(8,entries.length)
    const up=below<limit*row+20&&above>below
    const count=Math.max(1,Math.min(limit,Math.floor(((up?above:below)-20)/row)))
    const first=Math.max(0,Math.min(entries.length-count,entries.indexOf(option)-Math.floor(count/2)))
    const host=document.createElement('div')
    host.popover='manual'
    host.inert=true
    host.setAttribute('aria-hidden','true')
    host.style.cssText='all:initial!important;position:fixed!important;inset:auto!important;margin:0!important;pointer-events:none!important;'
    const menu=document.createElement('div')
    menu.style.cssText=`box-sizing:border-box;width:max-content;max-width:${innerWidth-12}px;min-width:${Math.min(innerWidth-12,Math.max(154,rect.width))}px;
      background:Canvas;color:CanvasText;padding:4px;border:1px solid #858b9590;border-radius:8px;box-shadow:0 5px 18px #0003;
      font:${font}px system-ui;direction:${style.direction};color-scheme:${style.colorScheme}`
    host.attachShadow({mode:'closed'}).append(menu)
    for(const o of entries.slice(first,first+count)){
      const item=document.createElement('div')
      item.style.cssText=`position:relative;line-height:${row}px;padding-inline:29px 16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;border-radius:4px;`
      item.textContent=o.label
      if(o.matches(':disabled'))item.style.opacity='.48'
      if(o.selected){
        const tick=document.createElement('span')
        tick.textContent='✓'
        tick.style.cssText='position:absolute;inset-inline-start:8px'
        item.append(tick)
      }
      menu.append(item)
      if(o===option)item.animate({backgroundColor:'#225fc9',color:'white'},
        {delay:350,duration:90,fill:'forwards'})
    }
    const token=crypto.getRandomValues(new Uint32Array(4)).join('-')
    const finish=commit=>{
      clearTimeout(expiry)
      const open=host.matches(':popover-open')
      host.remove()
      delete globalThis.itsaDemoPicker
      if(!commit)return
      const remaining=choices()
      const targets=find().filter(visible)
      if(!open||changed()||el.selectedIndex!==previous||remaining.length!==1||remaining[0]!==option||
         option.value!==expected||targets.length!==1||targets[0]!==el||
         el.closest('[inert],[aria-disabled=true]')||!uncovered(el.getBoundingClientRect()))
        return {error:'The dropdown changed before selection.'}
      return select()
    }
    // Save only in this document's isolated extension world. Timeout, tab
    // navigation and cancellation must never apply a delayed selection.
    globalThis.itsaDemoPicker?.finish(false)
    const expiry=setTimeout(()=>finish(false),5000)
    globalThis.itsaDemoPicker={token,finish}
    document.documentElement.append(host)
    host.showPopover()
    const size=menu.getBoundingClientRect()
    const left=rtl?rect.right-size.width:rect.left
    host.style.setProperty('left',Math.max(6,Math.min(left,innerWidth-size.width-6))+'px','important')
    host.style.setProperty('top',Math.max(4,up?rect.top-size.height-gap:rect.bottom+gap)+'px','important')
    return {picker:token,box:ok.box}
  }else return {error:'Unsupported action.'}
  return ok
}
