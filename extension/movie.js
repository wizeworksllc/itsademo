// The recording page is a private extension document, never Studio or the
// website being recorded. Bind its port to one nonce and one browser tab.
function createMovie(tab,cloud){
  const key=crypto.randomUUID(),url=chrome.runtime.getURL('review.html#'+key)
  let port,pending,closed=false,heartbeat,reviewId
  let paused=false
  const fail=()=>Error('The recorder disconnected. No video was saved. Check tab access and try again.')
  function close(){
    if(closed)return
    closed=true
    clearInterval(heartbeat)
    chrome.runtime.onConnect.removeListener(connect)
    pending?.reject(fail())
    port?.disconnect()
  }
  function connect(p){
    if(p.name!=='movie:'+key||p.sender?.url!==url||p.sender.frameId!==0||port)return
    port=p
    p.onDisconnect.addListener(close)
    p.onMessage.addListener(m=>{
      if(m.op==='focus-private'&&paused&&!closed&&p.sender.tab?.id===reviewId){
        void chrome.tabs.update(tab,{active:true}).catch(()=>{})
      }else if(m.op===pending?.op)pending.resolve()
    })
  }
  async function wait(op,send){
    if(closed)throw fail()
    let timeout
    try{
      await new Promise((resolve,reject)=>{
        pending={op,resolve,reject}
        timeout=setTimeout(()=>reject(fail()),10000)
        send()
      })
    }finally{clearTimeout(timeout);pending=null}
  }
  async function open(){
    chrome.runtime.onConnect.addListener(connect)
    await wait('ready',()=>chrome.tabs.create({url,active:false}).then(t=>{
      reviewId=t.id
    },close))
    if(!port||port.sender.tab?.id!==reviewId)throw fail()
    heartbeat=setInterval(()=>{
      try{port.postMessage({op:'ping'})}catch{close()}
    },3000)
  }
  return {
    close,
    check(){if(closed)throw fail()},
    async start(viewport){
      paused=false
      if(!port)await open()
      const id=await chrome.tabCapture.getMediaStreamId({targetTabId:tab,consumerTabId:reviewId})
      await wait('start',()=>port.postMessage({op:'start',id,viewport,cloud}))
    },
    async pause(){
      if(port){
        await wait('private',()=>port.postMessage({op:'private'}))
        paused=true
      }
    },
    async finish(cloud){
      paused=false
      if(!port)throw Error('The scenario needs a step to record after sign-in.')
      await wait('finish',()=>port.postMessage({op:'finish',cloud}))
      close()
      await chrome.tabs.update(reviewId,{active:true})
    }
  }
}

// Run before starting or resuming, during waits, and after actions. A
// detected login outside a planned checkpoint invalidates the whole take.
async function safeScreen(link){
  const [r]=await chrome.scripting.executeScript({target:{tabId:link.tab},args:[link.origin],func:origin=>{
    if(location.origin!==origin||self!==top)return false
    const sensitive=[...document.querySelectorAll('input[type=password],input[autocomplete~=username],input[autocomplete~=one-time-code],input[autocomplete~=current-password],input[autocomplete~=new-password]')]
      .some(el=>el.getClientRects().length&&el.checkVisibility({visibilityProperty:true,opacityProperty:true}))
    return sensitive?false:{width:innerWidth,height:innerHeight}
  }})
  if(!r?.result)throw Error('Sign-in or verification is visible. Insert Sign in privately before login, or finish signing in first.')
  return r.result
}
