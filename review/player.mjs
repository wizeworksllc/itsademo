import { readFileSync, writeFileSync } from 'node:fs';
const root = 'recordings/review/';
const chapters = JSON.parse(readFileSync(root+'chapters.json'));
const icon = readFileSync('images/favicon-128.png').toString('base64');
// Each shot uses a chapter index or null if the camera never reached it.
const notes = [
  ['LinkedIn','Standard Tier','WizeWorks published a Page update, then replied from RocketEase to a public test comment on that same post. The reply was verified on LinkedIn.',[
    [null,'Open','Sign in and open WizeLens on camera.'],
    [1,'Partial','LinkedIn went straight to the picker. Page selection and sync are visible. The consent screen is still missing.','rw_organization_admin'],
    [5,'Captured','Write, publish and open the Page update on LinkedIn.','w_organization_social'],
    [9,'Captured','Review the Page trend and top posts.','r_organization_social · rw_organization_admin'],
    [10,'Captured','Open the matching test comment in Inbox, reply as WizeWorks and verify Sent.','r_organization_social_feed · w_organization_social_feed']
  ]],
  ['TikTok','Direct Post','TikTok returned automatically. The five-second still shows the WizeWorks account picker in RocketEase. Private publishing and draft delivery have separate receipts.',[
    [1,'Partial','The connection menu and returned picker are visible. Sign-in, the TikTok scope list and consent still need recording.'],
    [6,'Captured','Confirm creator identity and avatar in the posting panel.','user.info.basic · user.info.profile'],
    [3,'Captured','Read the filtered follower total. The account showed zero in this view.','user.info.stats'],
    [4,'Captured','Create a video, open the empty privacy menu, select Only me, review interaction controls, disclosure and music terms, then publish.','video.publish'],
    [9,'Partial','The second clip reaches Sent to drafts. Open its notification in TikTok on the phone.','video.upload'],
    [8,'Partial','The private post has a Published receipt. Open that post in TikTok on the phone.','video.publish'],
    [14,'Partial','RocketEase Posts shows the result. Verify a provider-backed list or link separately.','video.list']
  ]],
  ['Google','Google sign-in and YouTube','Google showed its warning and four YouTube permissions. WizeWorks published a 12-second video and replied from Inbox. A signed-out viewer could see both the video and the reply.',[
    [0,'Captured','Keep app.rocketease.com visible in Chrome.'],
    [1,'Partial','The Google account chooser and RocketEase return are visible. A separate web-client consent screen is missing. The sign-in account differed from the one in the checklist.'],
    [3,'Captured','Connect through rocketease-providers, show the warning, review all four permissions, approve and select WizeWorks.','youtube.readonly'],
    [10,'Captured','Attach the playback test, publish to WizeWorks and verify the YouTube receipt.','youtube.upload'],
    [14,'Captured','Reply in Inbox, confirm Sent and open the public thread on YouTube.','youtube.force-ssl'],
    [17,'Partial','The report includes the upload date. Capture the channel again once metrics are available.','yt-analytics.readonly'],
    [18,'Partial','Check Business Profile quota, connect and choose the location.','business.manage'],
    [19,'Partial','Enter a populated GA4 property in Tracking, connect and show its report.','analytics.readonly']
  ]],
  ['Meta','Facebook Page and Instagram','WizeLens shows both WizeWorks accounts as healthy. The Page test and Instagram Reel have separate Published receipts. The Page was added from a pending connection, so this cut skips Facebook Login.',[
    [1,'Partial','The Page selection and account health are visible. Capture sign-in, the full consent screen and Instagram selection.','pages_show_list · instagram_basic · business_management'],
    [5,'Captured','Review the Facebook post and first comment, publish to the Page, then follow the Instagram Reel through delivery.','pages_manage_posts · instagram_content_publish'],
    [11,'Captured','Reply to both public test comments from Inbox. Check Sent for each and verify the Facebook reply on the Page.','pages_read_user_content · pages_manage_engagement · instagram_manage_comments'],
    [null,'Open','Use approved test conversations for Messenger and Instagram DM replies.','pages_messaging · instagram_manage_messages'],
    [17,'Captured','Filter to the Facebook Page for engagement and follower count, then review Instagram audience and top posts.','read_insights · pages_read_engagement · instagram_manage_insights'],
    [null,'Open','Show ad results and the boost confirmation. Obtain explicit budget approval before spending.','ads_read · ads_management'],
    [null,'Open','A fresh view showed the Facebook comment, but the open tab stayed empty. Record a new arrival without refreshing and verify its webhook receipt.','pages_manage_metadata']
  ]]
];
for (const [index,[title,,,shots]] of notes.entries()) {
  const key = Object.keys(chapters)[index];
  if (!key?.endsWith('-'+title)) throw Error('Network order mismatch for '+title);
  for (const [i,status] of shots) {
    if (i===null ? status!=='Open' : !chapters[key][i]) throw Error('Invalid shot link for '+title);
  }
}
const page = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>RocketEase • Review recordings</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f7f7f8;color:#171921;font:15px/1.45 "Segoe UI",sans-serif}
main{max-width:1460px;margin:auto;padding:0 4vw 60px}header,nav,.line{display:flex;align-items:center;gap:14px}
header{height:74px;border-bottom:1px solid #dddfe4}header strong{font-size:20px;letter-spacing:-.8px}img{width:30px}
header span{margin-left:auto;color:#616575}h1{font-size:clamp(28px,3.5vw,52px);letter-spacing:-.05em;margin:26px 0 0}
p{margin:4px 0 20px;color:#515766}nav{border-bottom:1px solid #d7dae0;margin:18px 0 24px;gap:25px}
button{font:inherit;background:transparent;cursor:pointer;color:inherit;border:0;text-align:left;padding:0}
nav button{padding:12px 0;border-bottom:3px solid transparent;font-size:17px;font-weight:600}
nav button[aria-pressed=true]{border-color:#d8252c;color:#ba1a23}
button:hover,a:hover{text-decoration:underline}button:focus-visible,a:focus-visible{outline:3px solid #526fd2}
.grid{display:grid;grid-template-columns:minmax(0,1fr) 310px;gap:22px}video{display:block;width:100%;aspect-ratio:16/9;background:#15161a;border-radius:10px}
aside{border:1px solid #e1e3ea;background:white;border-radius:10px;align-self:start;overflow:hidden}
h2{font-size:23px;letter-spacing:-.6px;margin:0}aside h2{padding:14px 16px;font-size:17px}
#cuts{max-height:calc(38vw - 60px);overflow:auto}#cuts button{display:flex;align-items:center;padding:12px 14px;width:100%;gap:14px;border-top:1px solid #ececf0;font-size:14px}
time{font:13px Consolas,monospace;color:#596172}#cuts button[aria-current=true]{background:#fff0ef;color:#99171a;font-weight:600}
.line{justify-content:space-between;margin:18px 0 6px}a,.jump{font-weight:600;color:#a91e26}
ol{padding:0;list-style:none}li{display:grid;align-items:start;grid-template-columns:30px 90px 1fr 54px;gap:12px;padding:16px 0;border-top:1px solid #dddfe4}
li small{display:block;font:13px/1.6 Consolas,monospace;color:#555e73;overflow-wrap:anywhere}
li b{font-size:14px;color:#73511b}li b.Captured{color:#14624b}li b.Open{color:#646875}i{font:14px Consolas;color:#697283}
footer{color:#545a68;font-size:14px;border-top:1px solid #d7dae0;padding-top:16px}
@media(max-width:860px){.grid{grid-template-columns:1fr}#cuts{max-height:195px}nav{gap:15px}nav button{font-size:15px}header span{font-size:12px}li{grid-template-columns:20px 1fr 46px;gap:6px}li div{grid-row:2;grid-column:2/-1}.line{flex-wrap:wrap}h2{font-size:20px}}
</style><main><header><img alt="" src="data:image/png;base64,${icon}"><strong>ItsaDemo!</strong><span>WizeLens &nbsp; / &nbsp; 14 Dec 2026</span></header>
<h1>RocketEase app review</h1>
<p>Four working cuts · 1080p · 30 fps · English captions. See each checklist for the remaining sign-in, permission and feature recordings.</p>
<nav aria-label="Networks"></nav><div class="grid"><section><video controls playsinline preload="auto"></video>
<div class="line"><h2 id="heading"></h2><a id="mp4">Open MP4 ↗</a></div><p id="intro"></p></section>
<aside><h2>Chapters</h2><div id="cuts"></div></aside></div>
<h2>Shot checklist</h2><ol></ol>
<footer>Scope names follow RocketEase’s review plan. A visible setup option or receipt does not establish an OAuth grant. The Meta plan names 16 distinct permissions under a heading of 24. Reconcile the scope list before submission.</footer></main>
<script>
const chapters=${JSON.stringify(chapters)}, notes=${JSON.stringify(notes)};
const $=s=>document.querySelector(s), video=$('video'), files=Object.keys(chapters);
let list;
function clock(frame){const s=Math.floor(frame/30);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')}
function jump(i){video.currentTime=(list[i].frame+1)/30;video.play().catch(()=>{});if(video.getBoundingClientRect().top<0)video.scrollIntoView({block:'center'})}
function select(n){
  const [title,heading,intro,shots]=notes[n];list=chapters[files[n]];
  video.pause(); video.src=files[n]+'.mp4';video.setAttribute('aria-label',title+' review draft');
  $('#mp4').href=video.src;$('#heading').textContent=title+' / '+heading;$('#intro').textContent=intro;
  Array.from($('nav').children).forEach((el,i)=>el.setAttribute('aria-pressed',i===n));
  $('#cuts').innerHTML=list.map((c,i)=>'<button onclick="jump('+i+')"><time>'+clock(c.frame)+'</time>'+c.label+'</button>').join('');
  $('#cuts').scrollTop=0;
  $('ol').innerHTML=shots.map(([i,state,note,scopes],k)=>'<li><i>'+String(k+1).padStart(2,'0')+'</i><b class="'+state+'">'+state+'</b><div>'+note+'<small>'+(scopes||'')+'</small></div>'+(i===null?'':'<button class="jump" onclick="jump('+i+')">'+clock(list[i].frame)+'</button>')+'</li>').join('');
  mark();
}
function mark(){const index=list.findLastIndex(c=>c.frame<=video.currentTime*30+.01);Array.from($('#cuts').children).forEach((el,i)=>el.setAttribute('aria-current',i===index))}
$('nav').innerHTML=notes.map(([title],i)=>'<button onclick="select('+i+')">'+title+'</button>').join('');
video.ontimeupdate=mark;select(0);
</script></html>`;
writeFileSync(root+'index.html',page);
