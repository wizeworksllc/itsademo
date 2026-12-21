import {icon} from './ui.mjs'
export const $=s=>document.querySelector(s)
export function recorderInstallGuide({retry=false}={}){
 const folder=location.hostname==='studio.itsademo.app'
  ?'<a href="/recorder.zip" download>Download the extension</a> and extract the ZIP.'
  :'Use the extension folder in your local checkout.'
 return `<p>Install <strong>ItsaDemo! Scenario Recorder</strong> from the <a href="https://chromewebstore.google.com/detail/itsademo-scenario-recorde/adecapgjeajpakfdlnjbjdplccabehbl" target="_blank" rel="noopener noreferrer">Chrome Web Store</a> in the same browser profile as Workspace.</p>
  <p>Already installed? Check that it’s enabled. ${retry?'Choose Check again. If it still doesn’t respond, save your edits and refresh this tab.':'Save your edits and refresh this tab.'}</p>
  <details><summary>Using a downloaded extension?</summary><p>${folder} In Chrome or Edge, open Extensions, enable Developer mode and choose Load unpacked. Select the folder containing manifest.json. To update, replace the files in that folder and choose Reload.</p></details>`
}
// Round total runtime like completion emails. Seek points keep their frame offsets.
export function videoDuration(seconds){
 const total=Math.max(1,Math.round(seconds))
 return Math.floor(total/60)+':'+String(total%60).padStart(2,'0')
}
export const esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
const more={
 home:'M2 11 12 2l10 9M5 9v12h5v-7h4v7h5V9',
 layers:'m2 7 10-5 10 5-10 5Zm0 5 10 5 10-5M2 17l10 5 10-5',
 list:'M8 5h13M8 12h13M8 19h13M3 5h.4M3 12h.4M3 19h.4',
 screen:'M3 4h18v13H3zM12 17v3m-4 0h8',
 recordings:'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2M10 9v6l5-3Z',
 server:'M3 3h18v7H3zM3 14h18v7H3zM6 6.5h1m-1 11h1',
 settings:'M10 2h4l.7 2.4 2 .9 2.4-1.1 2.2 3.5L19.5 10v4l1.8 2.3-2.2 3.5-2.4-1.1-2 .9L14 22h-4l-.7-2.4-2-.9-2.4 1.1-2.2-3.5L4.5 14v-4L2.7 7.7l2.2-3.5 2.4 1.1 2-.9ZM16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM15 15l6 6',
 grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 right:'m9 5 7 7-7 7',panel:'M3 4h18v16H3zM9 4v16',clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
 save:'M4 3h13l4 4v14H3V3zM7 3v6h9V3M8 21v-8h8v8',lock:'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3',
 target:'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 1v6m0 10v6M1 12h6m10 0h6',
 grip:'M9 5h.2M9 12h.2M9 19h.2M15 5h.2M15 12h.2M15 19h.2',
 rocket:'M5 13Q10 2 22 2q0 12-11 17ZM9 8H5L2 13h4m10 2v4l-5 3v-4m-5-1-4 5 5-3M17 9a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 play:'M5 3v18l15-9Z',circle:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0'
}
export const ic=k=>!k?'':more[k]?`<svg aria-hidden="true" class="icon ${k}" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="${more[k]}"/></svg>`:icon(k)
export const btn=(a,t='',k='',c='',label='')=>`<button type="button" data-act="${esc(a)}" class="${c}" ${label?'title="'+esc(label)+'" aria-label="'+esc(label)+'"':''}>${ic(k)}${esc(t)}</button>`
export const options=(arr,selected)=>arr.map(x=>{
 const [v,t]=Array.isArray(x)?x:[x,x]
 return `<option value="${esc(v)}" ${v===selected?'selected':''}>${esc(t)}</option>`
}).join('')
export const videoKind=j=>j.assembled?'Edited video':'Recording'
export const videoAccess=j=>j.shared?'Public · Link only':'Private'
export const editLabel=j=>j.assembled?(j.editSource!=null?'Open current edit':''):'Edit video'
export const when=t=>t?new Date(t).toLocaleString('en-US',{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'}):'—'
export const takeRef=j=>'#'+j.id.slice(0,8).toUpperCase()
export const takeStamp=j=>esc(new Date(j.time).toLocaleString(undefined,{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit'})+' · '+takeRef(j))
export const tag=s=>`<span class="pill ${['Completed','Passed','Production','Online'].includes(s)?'good':['Failed','Interrupted','Declined'].includes(s)?'bad':['Running','Queued','Preparing','Recording','Rendering'].includes(s)?'wait':s==='Staging'?'blue':''}">${esc(s)}</span>`
export const tabs=(prefix,labels,current)=>`<div class="tabs">${labels.map(t=>btn(prefix+':'+t,t,'',current===t?'on':'')).join('')}</div>`
export const mark=name=>{
 const n=String(name)
 if(/rocketease/i.test(n))return `<span class="mark rocket">${ic('rocket')}</span>`
 if(/itsademo/i.test(n))return '<img class="mark" alt="" src="/mark.png">'
 const [c,l]=/^LinkedIn/.test(n)?['in','in']:/^Google/.test(n)?['google','G']:/^Instagram/.test(n)?['ig','◎']:/^Facebook/.test(n)?['fb','f']:/^Forma/.test(n)?['forma','//']:/^WizeLens/.test(n)?['lens','◉']:['',n[0]?.toUpperCase()||'?']
 return `<span aria-hidden="true" class="mark ${c}">${esc(l)}</span>`
}
export const flatten=d=>d.scenes.flatMap((scene,i)=>scene.steps.map((item,j)=>({scene,i,j,item})))
export const verbs={click:'Click',type:'Enter text',select:'Select',hover:'Hover',assert:'Verify',focus:'Zoom in',highlight:'Highlight',wide:'Zoom out',pause:'Wait',signIn:'Sign in privately'}
export const nameOf=s=>s.action==='pause'?
 (s.duration>=1000?`Wait ${s.duration/1000} ${s.duration===1000?'second':'seconds'}`:`Wait ${s.duration} ms`):
 verbs[s.action]+(s.value?' '+s.value:'')
let timeout
export function notify(t) {
 clearTimeout(timeout)
 $('#notice').textContent=t
 timeout=setTimeout(()=>$('#notice').textContent='',5000)
}
export function ask(title,content,ok='Save',validate=()=>{},setup) {
 const box=$('#prompt')
 if(box.open)return Promise.resolve(null)
 box.innerHTML=`<form><h2 id="question">${esc(title)}</h2>${content}<p class="error" role="alert"></p><footer>${btn('dismiss','Cancel')}<button class="primary">${esc(ok)}</button></footer></form>`
 return new Promise(resolve=>{
  // Wait for close before opening a follow-up dialog in the same element.
  let selection=null
  box.querySelector('form').oninput=()=>{box.querySelector('.error').textContent=''}
  box.querySelector('form').onsubmit=e=>{
   e.preventDefault()
   const data=Object.fromEntries(new FormData(e.target))
   try{validate(data)}catch(error){box.querySelector('.error').textContent=error.message;return}
   selection=data
   box.close()
  }
  box.onclose=()=>{box.replaceChildren();resolve(selection)}
  box.querySelector('[data-act=dismiss]').onclick=()=>box.close()
  setup?.(box.querySelector('form'))
  box.showModal()
 })
}
