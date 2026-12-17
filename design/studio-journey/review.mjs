import {chromium} from 'playwright'
import {dirname,resolve} from 'node:path'
import {pathToFileURL,fileURLToPath} from 'node:url'
import {writeFileSync as write} from 'node:fs'
const out=resolve(dirname(fileURLToPath(import.meta.url)),'../../platform/.local/studio-journey')
const screens=[
 ['login','Sign in to Studio','Use an existing account. A link from a completion email should take the author straight back to that video after sign-in.'],
 ['home','Start with the website','Give first-time users a place to paste an address. Set up a personal workspace and a draft in the background. Offer samples to anyone who wants to try it first.'],
 ['steps','Build the walkthrough by doing it','Each action adds a readable step. Undo removes the last step. On a phone, a large button mirrors the small highlighted target. This guided capture is a proposed feature.'],
 ['complete','Make the next step obvious','Show the last screen so the author can check the outcome. On a phone, place Review steps above the list once the walkthrough is complete.'],
 ['plan','Check the steps and audience','Keep recording private by default. Show the title, actions and audience together. Put optional controls in Recording settings. The author decides when to start.'],
 ['record','Show progress and let people leave','Follow the active step or leave the tab. The recording continues in the cloud. Stopping a run should preserve the steps for another attempt.'],
 ['video','Make the MP4 available immediately','Open the video when recording finishes. Put the download beside the title on desktop and above the player on a phone. Editing and recording again are optional.'],
 ['downloaded','Confirm that the download started','Keep the video open. Let the browser report when the file has finished saving. The author can watch the result again or return to My videos.'],
 ['signin','When the website needs a login','Sign in to the target site in a separate private browser before capturing any steps. Make it clear that the sign-in screen stays out of the finished video.'],
 ['script','When the author has a script','Accept a prepared walkthrough at the same starting point as a URL. Skip showing the steps and go straight to review, after site sign-in if needed.'],
 ['email','When the author returns by email','A recognizable still and title identify the recording. The still travels with a forwarded email. Watching a private video requires workspace access.'],
 ['library','When the author wants an older file','Give each finished video its own Download MP4 button. Returning users can get the file without reopening a project, starting a session or visiting the editor.'],
 ['once','Another route · Record as you go','For actions that change data, a second pass could create a duplicate project or publish twice. Try Record once in the prototype menu. Start after sign-in and capture the first pass.'],
 ['live','Finish without replaying any clicks','Keep the recording indicator visible. Finish goes straight to the same video and download screen. Use a separate, explicit action to run the steps again.']
]
const css=`
@font-face{font-family:Inter;src:url(../../../node_modules/@fontsource/inter/files/inter-latin-400-normal.woff2)}
@font-face{font-family:Montserrat;font-weight:800;src:url(../../../node_modules/@fontsource/montserrat/files/montserrat-latin-800-normal.woff2)}
*{box-sizing:border-box}
@page{size:1600px 1060px;margin:0}
body{margin:0;color:#202124;font:22px Inter,Arial,sans-serif;-webkit-print-color-adjust:exact}
section{break-after:page;width:1600px;height:1060px;overflow:hidden;position:relative;background:#f5f4f3;padding:48px 66px}
section:last-child{break-after:auto}
header{display:flex;align-items:center;gap:28px;font-size:19px;font-weight:500;color:#545660}
.logo{width:161px}
header span{margin-left:auto;font-weight:700;color:#c11d26}
h1,h2,p{margin:0}
h1,h2{font:800 45px/1.15 Montserrat,Arial,sans-serif;letter-spacing:-.045em}
h2{margin:27px 0 14px}
p{font-size:22px;line-height:1.45;color:#53555d;max-width:1220px}
.pair{position:absolute;top:277px;left:66px;right:66px;height:737px;display:flex;align-items:start;justify-content:space-between}
.pair img,.front img.screen{display:block;max-height:100%;max-width:76%;border-radius:13px;border:1px solid #dedde0;box-shadow:0 8px 28px #33121a0c}
.pair img:nth-child(2){max-width:23%;margin:auto 4px auto auto;border:6px solid #25252c;border-radius:23px}
.front h1{font-size:66px;margin-top:58px}
.front p{margin:16px 0 0;max-width:1250px;font-size:25px}
.front main{display:grid;grid-template-columns:1fr 1fr 1fr;gap:24px;margin-top:62px}
.front article{min-width:0}
.front img.screen{width:100%;max-width:100%;margin-bottom:25px}
h3{font:800 26px Montserrat;letter-spacing:-.03em;display:flex;gap:12px;margin:0}
h3 b{color:#c91d28}
article p{font-size:20px!important}
footer{position:absolute;bottom:52px;left:66px;right:66px;border-top:1px solid #cccbcc;padding-top:22px;font-size:19px;line-height:1.5;color:#53555d}
`
const head=(label,n)=>`<header><img src="../../../images/logo-full.png" alt="ItsaDemo!" class="logo"> Studio &nbsp; / &nbsp; ${label} <span>${n}</span></header>`
const html=`<!doctype html><html lang="en"><meta charset="utf-8"><title>Studio · Sign in to download</title><style>${css}</style><body>
<section class="front">${head('Journey proposal','DESIGN REVIEW')}
<h1>From sign-in to a finished video</h1>
<p>Today, the first screen asks people to manage a project and choose a recorder. Start with the website they want to show and guide them to a downloadable MP4.</p>
<main>${[['home','Open a site','Use the cloud by default. Ask for a separate website sign-in only when needed.'],['steps','Show the steps','Build a reusable walkthrough from clicks or import a script. Check the actions before replaying them.'],['video','Get the video','Watch, download or come back through the email. A single recording needs no extra export.']].map(([p,t,s],j)=>`<article><img class="screen" src="desktop-${p}.png"><h3><b>0${j+1}</b>${t}</h3><p>${s}</p></article>`).join('')}</main>
<footer><strong>Try it in Studio.html</strong> &nbsp; Sign in with the sample account and create a project in Forma. Then try SauceDemo with private sign-in.<br>The prototype runs offline. It simulates site access and recording, then plays and downloads existing sample MP4s.</footer></section>
${screens.map(([key,title,text],j)=>`<section>${head(j<8?'First recording':'Other ways through Studio',String(j+1).padStart(2,'0')+' / '+screens.length)}<h2>${title}</h2><p>${text}</p><div class="pair"><img alt="Desktop" src="desktop-${key}.png"><img alt="Phone" src="mobile-${key}.png"></div></section>`).join('')}</body></html>`
write(out+'/review.html',html)
const b=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
try{
 const page=await b.newPage({viewport:{width:1600,height:1060}})
 await page.goto(pathToFileURL(out+'/review.html').href)
 await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode()))})
 const overlap=await page.evaluate(()=>Array.from(document.querySelectorAll('section')).filter(s=>(s.querySelector('p').getBoundingClientRect().bottom>s.querySelector('.pair,main').getBoundingClientRect().top||s.scrollHeight>s.clientHeight)).map(s=>s.querySelector('h2,h1').textContent))
 if(overlap.length)throw Error('Overflow on '+overlap)
 await page.screenshot({path:out+'/Overview.png'})
 await page.pdf({path:out+'/Journey.pdf',preferCSSPageSize:true,printBackground:true,tagged:true})
 console.log('Rendered overview and '+screens.length+' pairs.')
}finally{await b.close()}
