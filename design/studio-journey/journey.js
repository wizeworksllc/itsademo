const $=s=>document.querySelector(s)
const root=$('#app')
const paths={
 next:'M4 12h16m-7-7 7 7-7 7',back:'M20 12H4m7-7-7 7 7 7',chev:'m9 6 6 6-6 6',
 lock:'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3m-4 5v2',
 globe:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM3 12h18M12 3q-8 9 0 18 8-9 0-18Z',
 cloud:'M7 18a5 5 0 0 1-1-10 7 7 0 0 1 13 2 4 4 0 0 1-1 8Z',
 file:'M14 3H5v18h14V8l-5-5v5h5M9 12h6m-6 4h4',
 plus:'M12 5v14M5 12h14',library:'M3 7h18v14H3ZM6 3h12M10 11v6l5-3Z',
 check:'m4 12 5 5L20 6',download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
 email:'M3 5h18v14H3z M3 6l9 7 9-7',restart:'M4 5v6h6M4 11a8 8 0 1 1 1 6',
 pointer:'M4 3l6 18 2.7-7.8L21 10Z',stop:'M5 5h14v14H5Z',record:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z',
 grid:'M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z',
 link:'M10 14l4-4m-5-1 4-4a4.24 4.24 0 1 1 6 6l-4 4m0 0-4 4a4.24 4.24 0 1 1-6-6l4-4',
 edit:'m4 16 12-12 4 4L8 20H4Zm9-9 4 4',undo:'M4 10h10a6 6 0 0 1 0 12M9 5l-5 5 5 5',
 play:'M7 4v16l13-8Z',video:'M3 6h13v12H3ZM16 10l5-3v10l-5-3',x:'M5 5l14 14M5 19 19 5'
}
const i=(key,w=18)=>`<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="${key==='play'?'currentColor':'none'}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[key]}"/></svg>`
const html=t=>String(t).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const btn=(a,text,c='bare',extra='')=>`<button class="${c}" data-do="${a}" ${extra}>${text}</button>`
const logo=`<img class="logo" alt="ItsaDemo!" src="${assets.logo}">`
const demos={
 forma:{site:'Forma',url:'forma.example/projects',title:'Create a project in Forma',time:'0:12',
 steps:['Open Projects','Click New project','Enter “Brand refresh”','Click Create project'],
 cues:['Click New project','Fill in the sample name','Click Create project'],
 areas:[[78.6,21,16.2,8.4],[22,43,56,14],[53.8,63,23.7,13]],
 at:[0,2.5,4.2,8.3]},
 store:{site:'SauceDemo',url:'www.saucedemo.com',title:'Find a product by price',time:'0:26',
 steps:['Open Products','Open the sort menu','Sort by lowest price','Open the bike light','Go back to Products'],
 cues:['Open the sort menu','Select Price (low to high)','Click Sauce Labs Bike Light','Click Back to products'],
 areas:[[83,7.6,15,6.5],[74,32.8,23,6.5],[52,19,32,14],[0.5,7,11,7]],
 at:[0,8,10.1,15.4,21.2]}
}
for (const key of Object.keys(demos)) {
 const a=assets[key], bytes=Uint8Array.from(atob(a.url.split(',')[1]),c=>c.charCodeAt(0))
 Object.assign(demos[key],{...a,url:demos[key].url,video:URL.createObjectURL(new Blob([bytes],{type:'video/mp4'}))})
}
const pageNames={login:'Sign in',home:'New demo',signin:'Private sign-in',steps:'Show steps',plan:'Review steps',record:'Recording',email:'Ready email',video:'Download',library:'My videos',once:'Record once',live:'Live controls'}
let key='forma',d=demos.forma,page='login',step=0,title=d.title,listed=false,needsLogin=false,returnTo='',run=null,finished=null,timer,noticeTimer
const pic=(n,demo=d)=>`<img class="frame" alt="" src="${demo.images[n]}">`
const tag=()=>listed?i('link',16)+'Public · Link only':i('lock',16)+'Private'
const back=(a,t)=>btn(a,i('back',16)+t,'bare back')
const heading=(t,sub='')=>`<h1 tabindex="-1">${t}</h1>${sub?'<p class="lead">'+sub+'</p>':''}`
const choose=(k,auth=k==='store')=>{key=k;d=demos[k];title=d.title;step=0;needsLogin=auth;listed=false;returnTo=''}
const save=()=>({key,title,listed})
function load(v){choose(v.key);title=v.title;listed=v.listed;step=d.steps.length-1}
function say(t){clearTimeout(noticeTimer);$('#notice').textContent=t;noticeTimer=setTimeout(()=>$('#notice').textContent='',3600)}
function topBar(){
 const phase={signin:0,steps:0,plan:1,record:1,video:2}[page]
 if(page==='live')return `<header>${logo}<span class="account">${i('lock',16)} Private session</span></header>`
 return `<header>${btn('home',logo,'brand','aria-label="New demo home"')}
 ${phase===undefined?'<span class="workspace">Personal workspace</span>':`<nav aria-label="Demo progress">${['Show steps','Record','Download'].map((s,j)=>`<span class="${j===phase?'now':j<phase?'done':''}" ${j===phase?'aria-current="step"':''}><b>${j<phase?i('check',14):j+1}</b>${s}</span>`).join('')}</nav>`}
 <div class="account">${btn('library',i('library')+'My videos')}${btn('logout','JD','avatar','aria-label="Sign out of the sample account" title="Sign out"')}</div></header>`
}
function dock(){
 return `<aside id="dock" aria-label="Prototype controls"><span>${i('grid',15)} Studio prototype</span>
 <select id="jump" aria-label="Jump to a mockup">${Object.keys(pageNames).map((p,j)=>`<option value="${p}" ${page===p?'selected':''}>${String(j+1).padStart(2,'0')} &nbsp; ${pageNames[p]}</option>`).join('')}</select>
 ${btn('reset',i('restart',15)+'Restart')}</aside>`
}
function login(){
 return `<div class="entry"><section><div class="entryInner">${logo}
 ${heading(returnTo?'Sign in to watch':'Welcome back',returnTo?'Your private video will open after sign-in.':'Sign in to your ItsaDemo! workspace.')}
 ${btn('enter','<svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.07 5.07 0 0 1-2.2 3.32v2.76h3.57c2.09-1.92 3.27-4.75 3.27-8.09Z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.29-2.66l-3.57-2.76A6.62 6.62 0 0 1 12 18.64c-2.86 0-5.28-1.93-6.15-4.53H2.17v2.84A11 11 0 0 0 12 23Z"/><path fill="#FBBC05" d="M5.85 14.11A6.7 6.7 0 0 1 5.5 12c0-.73.13-1.44.35-2.11V7.05H2.17a11 11 0 0 0 0 9.9Z"/><path fill="#EA4335" d="M12 5.36c1.62 0 3.06.56 4.2 1.65l3.15-3.15A10.52 10.52 0 0 0 12 1a11 11 0 0 0-9.83 6.05l3.68 2.84C6.72 7.29 9.14 5.36 12 5.36Z"/></svg>Continue with Google','outline wide')}
 <div class="or">or</div>
 <label>Email address<input readonly value="jordan@example.com"></label>
 <label>Password<input readonly value="••••••••••••"></label>
 ${btn('enter','Sign in '+i('next'),'red wide')}
 <small class="note">${i('lock',15)} Sample account. No credentials needed.</small></div></section>
 <div class="art" aria-hidden="true"><svg class="arcs" viewBox="0 0 700 900" preserveAspectRatio="xMidYMid slice">
 ${Array.from({length:42},(_,n)=>`<path fill="none" stroke="white" stroke-opacity=".34" d="M-100 ${380+n*15} C${450+n*3} ${450+n*19} ${100+n*12} ${-100+n*13} 830 ${-50+n*17}"/>`).join('')}</svg>
 <div class="artStack"><div class="show"><div class="dots"><b></b><b></b><b></b></div>${pic(0,demos.forma)}
 <div class="cursor">${i('pointer',46)}<span>Jordan</span></div></div>
 <div class="strip">${i('play',21)}<span>00:06</span><div class="clips">${[0,0,1,2,3,3].map(j=>pic(j,demos.forma)).join('')}<b></b></div></div></div>
 <div class="caption"><strong>Show it once.</strong><br>Make a demo you can run again.</div></div></div>`
}
function home(){
 return `<main class="home"><div class="homeIntro">${heading('What would you like to demo?','Open a website and walk through the steps you want in your video.')}
 <form id="address"><label for="site">Website address</label>
 <div class="url"><div>${i('globe',21)}<input id="site" required autocomplete="off" placeholder="https://yourwebsite.com" inputmode="url"></div>${btn('open','Open website '+i('next'),'red')}</div>
 <label class="tick"><input type="checkbox" id="auth">I need to sign in to this website first</label>
 <small class="offline">This prototype uses sample sites. Your address stays on this device.</small>
 <div id="simulation" role="status" hidden>For this offline prototype, choose a sample below to stand in for your website. The address stays on this device.</div></form>
 ${btn('import',i('file',17)+'I already have a script','text')}
 <div id="importbox" hidden><b>Import a walkthrough</b><p>In Studio you would choose a script file. Use the bundled example here to skip building steps.</p>${btn('useScript',i('file')+'Use live-store.json '+i('next'),'outline')}</div></div>
 <section class="samples"><h2>Try a sample</h2>
 ${Object.entries(demos).map(([k,s])=>`<button class="sample" data-do="sample-${k}">${pic(0,s)}<span><b>${s.title}</b><small>${s.site} &nbsp; · &nbsp; ${k==='store'?'With sign-in':'No sign-in needed'}</small></span>${i('next',21)}</button>`).join('')}
 </section></main>`
}

function browser(inner,mode){
 return `<div class="browser"><div class="chrome"><span class="dots"><b></b><b></b><b></b></span><span>${i('lock',13)} ${d.url}</span><small>${mode}</small></div>${inner}</div>`
}
function signIn(){
 return `<main>${back('home','New demo')}${heading('Sign in to '+d.site,'Only you can see this part. Continue when you reach the page where your demo should start.')}
 <div class="layout"><div>${browser(`<div class="siteLogin"><div><h2>${d.site}</h2><div class="dummy">Sample user</div><div class="dummy">••••••••••••</div>${btn('signed','Sign in with sample account','dark wide')}</div></div>`,'Private browser')}</div>
 <aside class="rail"><h2>${i('lock',21)} Recording is off</h2><p>Your sign-in stays out of the video and the saved steps.</p><hr><h3>After sign-in</h3>
 <p>${returnTo==='plan'?'Check your script before recording.':'Show what you want people to do, one click at a time.'}</p><small>Simulated login. No account or password needed.</small></aside></div></main>`
}
function steps(){
 const done=step===d.steps.length-1, [x,y,w,h]=d.areas[step]||[]
 const spot=done?'':btn('doStep','<span></span>','spot',`style="left:${x}%;top:${y}%;width:${w}%;height:${h}%" aria-label="${d.cues[step]}"`)
 return `<main>${back('home','New demo')}${heading(done?'All steps captured':'Show the steps',done?'Review the steps before ItsaDemo records your walkthrough.':'Use the highlighted controls in the sample. Each action adds a step you can replay.')}
 <div class="layout"><div>${browser(`<div class="scene">${pic(step)}${spot}</div>`,'Practice')}
 ${done?'':`<div class="hint">${i('pointer',18)}<span>${d.cues[step]}</span>${btn('doStep','Try this step '+i('next',15),'text')}</div>`}</div>
 <aside class="rail"><h2>Your steps <span class="count">${step+1}</span></h2>
 <ol>${d.steps.slice(0,step+1).map((s,j)=>`<li><b>${j+1}</b>${s}</li>`).join('')}</ol>
 ${step?btn('undo',i('undo',16)+'Undo last step','bare back'):''}
 <div class="bottom">${btn('plan','Review steps '+i('next'),'red wide',done?'':'disabled')}
 <small>${done?'You can still go back and make changes.':'This practice run won’t appear in your video.'}</small></div></aside></div></main>`
}
// An alternative to showing actions and then replaying them. Only the
// three sample interactions advance the local preview.
function once(){
 const recording=page==='live', done=step===d.steps.length-1
 const [x,y,w,h]=d.areas[step]||[]
 const spot=recording&&!done?btn('advance','<span></span>','spot',`style="left:${x}%;top:${y}%;width:${w}%;height:${h}%" aria-label="${d.cues[step]}"`):''
 const caption=recording?'Recording':'Preview'
 return `<main>${recording?'':back('home','New demo')}
 ${recording?heading(done?'Ready to finish?':'Recording your walkthrough',done?'Finish recording to review and download your MP4.':'Use the sample site as you normally would. Stay here until you finish.'):heading('Record as you go','Show the process once. Studio will save what you do without repeating it.')}
 <div class="layout"><div>${browser(`<div class="scene">${pic(step)}${spot}</div>`,caption)}
 ${recording&&!done?`<div class="hint">${i('pointer')} ${d.cues[step]} ${btn('advance','Try this step '+i('next',15),'text')}</div>`:''}</div>
 <aside class="rail">${recording?`<h2><span class="dot"></span>Recording</h2><p>${html(title)}</p>
 <ol>${d.steps.slice(0,step+1).map((s,j)=>`<li><b>${j+1}</b>${s}</li>`).join('')}</ol>
 <div class="bottom">${btn('finish',i('stop')+'Finish recording','red wide',done?'':'disabled')}${btn('discard','Discard sample','bare wide')}</div>`:
 `<h2>${i('video',22)} One take</h2><p>Recording begins when you press Start. Everything visible inside the browser will be in the video.</p>
 <hr><h3>Private · My workspace</h3><p>Your email will include one still. Only workspace members can watch the video.</p>
 <div class="bottom">${btn('live',i('record',20)+'Start recording','red wide')}<small>Simulated capture of the Forma sample.</small></div>`}
 </aside></div></main>`
}
function list({playing=false,progress=-1}={}){
 return `<div class="lines">${d.steps.map((s,j)=>{
 const el=playing?'button':'div', status=progress<0?'':j<progress?'passed':j===progress?'active':'waiting'
 return `<${el} class="line ${status}" ${playing?'data-do="seek-'+j+'"':''}>${playing?'':`<b>${j<progress?i('check',15):j+1}</b>`}
 ${pic(j)}<span>${s}</span>${playing?'<time>0:'+String(Math.round(d.at[j])).padStart(2,'0')+'</time>':''}</${el}>`
 }).join('')}</div>`
}
function plan(){
 return `<main class="mid">${back('editSteps','Show steps')}${heading('Ready to record?','ItsaDemo will repeat these steps in a fresh take.')}
 <div class="layout"><div><label>Video title<input id="title" maxlength="65" value="${html(title)}"></label>
 <div class="between"><h2>${d.steps.length} steps</h2>${btn('editSteps',i('edit',16)+'Change steps','text')}</div>${list()}</div>
 <aside class="rail"><h2>${i('cloud',22)} Cloud recording</h2><p>You can close this tab after recording starts. We’ll email you when the video is ready.</p>
 <label>Who can watch?<select id="audience"><option value="private">Private · My workspace</option><option value="public" ${listed?'selected':''}>Public · Anyone with the link</option></select></label>
 <small id="audienceInfo">${accessCopy()}</small>
 <details><summary>Recording settings</summary><p>${key==='store'?'Captions and highlights':'Automatic zoom'} · 1440 × 810 · MP4</p><small>These settings are fixed for this sample video. A paired computer would also be available here.</small></details>
 ${btn('start',i('record',20)+'Start recording','red wide')}
 <small>Sample run only. No sites or accounts will change.</small></aside></div></main>`
}
function accessCopy(){return listed?'Anyone with the link can watch. The video won’t be listed.':'Only workspace members can watch. The email includes one still.'}
function progress(){
 const f=Math.min(1,(Date.now()-run.start)/10000),n=Math.min(d.steps.length-1,Math.floor(f*d.steps.length))
 return `<main class="mid">${heading(f>.91?'Finishing your video':'Recording in the cloud','You can close this tab. We’ll send you an email with a link to your video.')}
 <div class="layout"><div>${browser(`<div class="scene">${pic(n)}</div>`,'Recording')}
 <progress aria-label="Recording progress" max="1" value="${f}"></progress>
 <div class="between"><strong>${html(title)}</strong><small>Step ${n+1} of ${d.steps.length}</small></div></div>
 <aside class="rail"><h2><span class="dot"></span>Recording</h2>${list({progress:n})}
 <div class="bottom">${btn('library','Go to my videos '+i('next'),'outline wide')}${btn('cancel','Stop recording','bare wide')}</div></aside></div></main>`
}
function video(){
 return `<main>${back('library','My videos')}<div class="readyTop"><div><div class="success">${i('check')} Your video is ready</div>
 ${heading(html(title))}<div class="meta">${tag()}<em></em>${d.time}<em></em>MP4 · ${d.size} MB</div></div>
 <div class="download">${download()}<div id="receipt" role="status"></div></div></div>
 <div class="layout"><div><video controls playsinline src="${d.video}" poster="${d.images[0]}" aria-label="${html(title)}"></video>
 <div class="tools">${btn('editSteps',i('edit',16)+'Edit steps')}${btn('plan',i('restart',16)+'Record again')}</div></div>
 <aside class="rail"><h2>Jump to a step</h2>${list({playing:true})}</aside></div></main>`
}
function download(s=d){return `<a href="${s.video}" class="red" download="${s===demos.forma?'forma-project':'find-a-product-by-price'}.mp4">${i('download',19)}Download MP4</a>`}
function library(){
 let v=finished||{key:'forma',title:demos.forma.title,listed:false},s=demos[v.key]
 return `<main class="mid"><div class="between">${heading('My videos')}${btn('home',i('plus')+'New demo','red')}</div>
 ${run?`<button class="sample" data-do="record">${pic(0,demos[run.key])}<span><b>${html(run.title)}</b><small>Recording in the cloud</small></span>${i('chev')}</button>`:''}
 ${finished?`<div class="lib"><button class="sample" data-do="reopen">${pic(0,s)}<span><b>${html(v.title)}</b><small>${v.listed?'Public · Link only':'Private'} &nbsp; · &nbsp; ${s.time} &nbsp; · &nbsp; MP4</small></span>${i('chev')}</button>${download(s)}</div>`:''}
 ${!finished&&!run?'<p>Your first video will appear here. Choose New demo to get started.</p>':''}
 <div id="receipt" role="status"></div>
 ${finished?btn('email',i('email')+'View sample email','text'):''}</main>`
}
function email(){
 return `<main class="mail"><div class="letter">${logo}<small>${tag()}</small>
 ${heading('Your video is ready')}<p>${html(title)} &nbsp; · &nbsp; ${d.time}</p>
 <button class="scene" data-do="fromEmail" aria-label="Watch video">${pic(0)}<span>${i('play',27)}</span></button>
 ${btn('fromEmail','Watch in Studio '+i('next'),'red wide')}
 <small>${listed?'This link opens your workspace.':'You’ll need to sign in to this workspace to watch.'}</small></div></main>`
}
function go(p,replace=false){
 page=p
 const state={p,key,title,listed,needsLogin,step,returnTo}
 history[replace?'replaceState':'pushState'](state,'','#'+p)
 draw()
 window.scrollTo(0,0)
 $('h1')?.focus({preventScroll:true})
}
function draw(){
 const render={login,home,signin:signIn,steps,plan,record:progress,video,library,email,once,live:once}
 root.innerHTML=(['login','email'].includes(page)?'':topBar())+render[page]()+dock()
 document.body.className=page
 document.title=pageNames[page]+' · ItsaDemo! prototype'
 if (page==='home') $('#address').onsubmit=e=>{
  e.preventDefault()
  const address=$('#site').value.trim().toLowerCase()
  if (!address) return $('#site').focus()
  if (/^(https?:\/\/)?(www\.)?saucedemo\.com(\/.*)?$/.test(address)) return begin('store',true)
  if (/^(https?:\/\/)?forma\.example(\/.*)?$/.test(address)) return begin('forma',$('#auth').checked)
  $('#simulation').hidden=false
  $('.offline').hidden=true
  $('.samples').scrollIntoView({block:'nearest'})
 }
}
function begin(k,auth){
 if(run) return resume()
 choose(k,auth)
 go(auth?'signin':'steps')
}
function resume(){load(run);go('record')}
function start(offset=0,replace=false){
 clearInterval(timer)
 run={...save(),start:Date.now()-offset}
 go('record',replace)
 timer=setInterval(()=>{
  if(Date.now()-run.start>=10000){
   clearInterval(timer)
   finished=run;run=null
   if(page==='record'){load(finished);go('video',true)}
   else{if(page==='library')draw();say('Video ready. Open My videos to watch.')}
  }else if(page==='record'){
   const temp=document.createElement('div')
   temp.innerHTML=progress()
   for(const selector of ['.browser','.lines','.between','h1','progress']) $(selector).replaceWith(temp.querySelector(selector))
  }
 },500)
}
function jump(p,replace=false){
 clearInterval(timer);run=null;finished=null
 choose(p==='signin'?'store':'forma')
 if(p==='steps')step=0
 if(['plan','record','video','email','library'].includes(p))step=d.steps.length-1
 if(['video','email','library'].includes(p))finished=save()
 if(p==='record')return start(3600,replace)
 go(p,replace)
}
root.onchange=e=>{
 if(e.target.id==='jump')jump(e.target.value)
 if(e.target.id==='audience'){listed=e.target.value==='public';$('#audienceInfo').textContent=accessCopy()}
}
root.oninput=e=>{if(e.target.id==='title')title=e.target.value.trim()||d.title}
root.onclick=e=>{
 if(e.target.closest('a[download]')){
  $('#receipt').innerHTML=i('check',15)+'Download started'
  return
 }
 const el=e.target.closest('[data-do]')
 if(!el)return
 const a=el.dataset.do
 if(a==='open')return
 if(a.startsWith('seek-')){
  const v=$('video')
  v.currentTime=d.at[Number(a.slice(5))]
  v.play().catch(()=>say('Select Play in the video to continue.'))
  return
 }
 if(a.startsWith('sample-'))return begin(a.slice(7),a==='sample-store'||$('#auth').checked)
 switch(a){
  case 'enter':{
   const dest=returnTo==='video'?'video':finished||run?'library':'home'
   returnTo=''
   return go(dest)
  }
  case 'logout':returnTo='';return go('login')
  case 'reset':return jump('login')
  case 'home':if(run)return resume();returnTo='';return go('home')
  case 'import':$('#importbox').hidden=!$('#importbox').hidden;return
  case 'useScript':choose('store');returnTo='plan';return go('signin')
  case 'signed':if(returnTo==='plan'){step=d.steps.length-1;return go('plan')}return go('steps')
  case 'doStep':step++;go('steps',true);return
  case 'advance':step++;go('live',true);return
  case 'discard':step=0;return go('once',true)
  case 'finish':finished=save();return go('video',true)
  case 'undo':step--;return go('steps',true)
  case 'editSteps':step=d.steps.length-1;return go('steps')
  case 'start':return start()
  case 'cancel':clearInterval(timer);run=null;go('plan',true);return say('Recording stopped. Your steps are saved.')
  case 'record':return resume()
  case 'reopen':load(finished||{key:'forma',title:demos.forma.title,listed:false});return go('video')
  case 'email':load(finished);return go('email')
  case 'fromEmail':returnTo='video';return go('login')
  default:if(pageNames[a])go(a)
 }
}
window.onpopstate=({state})=>{
 if(!state)return jump('login',true)
 if(state.p==='record'&&!run)return go('library',true)
 choose(state.key,state.needsLogin)
 ;({title,listed,step,returnTo}=state)
 page=state.p
 draw()
}
const route=location.hash.slice(1)
jump(Object.hasOwn(pageNames,route)?route:'login',true)
