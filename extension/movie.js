// The recording page is a private extension document, never Studio or the
// website being recorded. Bind its port to one nonce and one browser tab.
const startupLabels={
  review:'opening the review tab',watermark:'loading the recording watermark',
  access:'requesting tab capture access',output:'preparing the recording canvas',
  stream:'opening the tab video stream',frame:'waiting for the first video frame',encoder:'starting the video encoder'
}
class RecorderStartError extends Error{
  constructor(stage,cause){
    const reason={timeout:'timed out',failed:'failed',disconnected:'lost its connection'}[cause]
    super('The recorder '+reason+' while '+startupLabels[stage]+'.')
    this.issue='start_'+stage+'_'+cause
  }
}
function createMovie(tab,cloud){
  const key=crypto.randomUUID(),url=chrome.runtime.getURL('review.html#'+key)
  let port,pending,closed=false,heartbeat,reviewId
  let paused=false,stage,report
  function fail(cause='disconnected'){
    if(!stage)return Error('The recorder disconnected. No video was saved. Check tab access and try again.')
    return new RecorderStartError(stage,cause)
  }
  function advance(next){
    stage=next
    report?.(stage)
  }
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
      const starting=pending?.op==='prepare'||pending?.op==='start'
      if(m.op==='focus-private'&&paused&&!closed&&p.sender.tab?.id===reviewId){
        void chrome.tabs.update(tab,{active:true}).catch(()=>{})
      }else if(m.op==='startup'&&starting&&Object.hasOwn(startupLabels,m.stage)){
        advance(m.stage)
      }else if(m.op==='startup-error'&&starting){
        pending.reject(fail('failed'))
      }else if(pending&&m.op===pending.op)pending.resolve()
    })
  }
  // The deadline covers both the Chrome API call and the reply from the
  // recorder. Closing a tab must interrupt either wait.
  async function wait(op,send){
    if(closed)throw fail()
    let timeout
    try{
      const reply=new Promise(resolve=>{pending={op,resolve}})
      const stopped=new Promise((_,reject)=>{
        pending.reject=reject
        timeout=setTimeout(()=>reject(fail('timeout')),op==='start'?20000:10000)
      })
      const sent=send()
      const work=op==='access'?sent:Promise.all([sent,reply]).then(([value])=>value)
      return await Promise.race([work,stopped])
    }finally{clearTimeout(timeout);pending=null}
  }
  async function open(){
    chrome.runtime.onConnect.addListener(connect)
    // A fast document can report ready before tabs.create returns its ID.
    const created=await wait('ready',()=>chrome.tabs.create({url,active:false}))
    reviewId=created.id
    if(closed||!port||!Number.isInteger(reviewId)||port.sender.tab?.id!==reviewId)throw fail('failed')
    heartbeat=setInterval(()=>{
      try{port.postMessage({op:'ping'})}catch{close()}
    },3000)
  }
  return {
    close,
    check(){if(closed)throw fail()},
    async start(viewport,onStage){
      paused=false
      report=onStage
      try{
        if(!port){
          advance('review')
          await open()
          // Prepare once, before requesting Chrome's short-lived stream ID.
          advance('watermark')
          await wait('prepare',()=>port.postMessage({op:'prepare',viewport,cloud}))
        }
        advance('access')
        const id=await wait('access',()=>chrome.tabCapture.getMediaStreamId({targetTabId:tab,consumerTabId:reviewId}))
        advance('stream')
        await wait('start',()=>port.postMessage({op:'start',id}))
      }catch(error){
        close()
        throw error instanceof RecorderStartError?error:fail('failed')
      }finally{stage=report=null}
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
