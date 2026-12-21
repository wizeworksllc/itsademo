import {readFile} from 'node:fs/promises'
import {runInNewContext} from 'node:vm'
import assert from 'node:assert/strict'
import {test} from 'node:test'

const code=await readFile(new URL('../extension/movie.js',import.meta.url),'utf8')
const secret='PRIVATE DETAILS'
function fixture({hang,deny,early,disconnect,wrongTab}={}){
  let connect,receive,closePort,closed=false,starts=0
  const stages=[]
  const chrome={
    runtime:{getURL:path=>'chrome-extension://test/'+path,onConnect:{
      addListener:fn=>{connect=fn},removeListener:()=>{connect=null}
    }},
    tabs:{create:async({url})=>{
      const tab={id:7}
      if(hang==='review')return tab
      const ready=()=>{
        connect?.({name:'movie:'+url.split('#')[1],sender:{url,tab:wrongTab?{id:2}:tab,frameId:0},
          onMessage:{addListener:fn=>{receive=fn}},onDisconnect:{addListener:fn=>{closePort=fn}},
          disconnect(){closed=true},
          postMessage({op}){
            if(op!=='start'&&op!=='prepare')return receive({op})
            if(op==='start')starts++
            const sequence=op==='prepare'?['watermark','output']:['stream','frame','encoder']
            for(const stage of sequence){
              if(stage!==sequence[0])receive({op:'startup',stage})
              if(disconnect===stage)return closePort()
              if(hang===stage)return
              if(deny===stage)return receive({op:'startup-error',error:secret})
            }
            receive({op})
          }})
        receive?.({op:'ready'})
      }
      if(early){ready();await new Promise(resolve=>setImmediate(resolve))}
      else setImmediate(ready)
      return tab
    },update:async()=>{}},
    tabCapture:{getMediaStreamId:async()=>{
      if(hang==='access')return new Promise(()=>{})
      if(deny==='access')throw Error(secret)
      return secret
    }}
  }
  // Advance the watchdog quickly, without relying on a real browser timeout.
  const create=runInNewContext(code+'\ncreateMovie',{chrome,crypto,
    setTimeout:fn=>setTimeout(fn,150),clearTimeout,setInterval,clearInterval})
  const movie=create(3,true)
  return {movie,stages,start:()=>movie.start({width:1280,height:720},stage=>stages.push(stage)),
    stats:()=>({starts,closed,listening:!!connect})}
}

test('early recorder readiness still requires a matching tab before accessing the stream',async()=>{
 const f=fixture({early:true})
 try{
  await f.start()
  assert.deepEqual(f.stages,['review','watermark','output','access','stream','frame','encoder'])
  await f.movie.pause()
  await f.start()
  assert.deepEqual(f.stages.slice(7),['access','stream','frame','encoder'])
  await f.movie.finish()
  assert.deepEqual(f.stats(),{starts:2,closed:true,listening:false})
 }finally{f.movie.close()}
 const wrong=fixture({wrongTab:true,early:true})
 await assert.rejects(wrong.start(),{issue:'start_review_failed'})
 assert.equal(wrong.stats().starts,0)
})

test('timeouts identify each startup stage and release the recorder',async()=>{
 await Promise.all(['review','watermark','output','access','stream','frame','encoder'].map(async hang=>{
  const f=fixture({hang})
  await assert.rejects(f.start(),{issue:'start_'+hang+'_timeout'})
  assert.equal(f.stats().listening,false)
  if(hang!=='review')assert.equal(f.stats().closed,true)
 }))
})

test('rejections and disconnects stay distinct and do not expose browser details',async()=>{
 for(const deny of ['watermark','output','access','stream','frame','encoder']){
  const f=fixture({deny})
  await assert.rejects(f.start(),error=>error.issue==='start_'+deny+'_failed'&&!error.message.includes(secret))
 }
 const f=fixture({disconnect:'frame'})
 await assert.rejects(f.start(),{issue:'start_frame_disconnected'})
})

test('stopping while waiting for Chrome access prevents a late start',async()=>{
 const f=fixture({hang:'access'})
 const wait=f.start()
 await new Promise(resolve=>setImmediate(resolve))
 f.movie.close()
 await assert.rejects(wait,{issue:'start_access_disconnected'})
 assert.equal(f.stats().starts,0)
})
