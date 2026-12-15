// Offline edit for the December WizeLens captures. All ranges use the original
// 30 fps frame numbers, with an exclusive end. Never apply masks to a retake.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';

const root = resolve('recordings/review');
const run = (tool, args) => execFileSync(tool, ['-v','error',...args], {cwd:root,encoding:'utf8'});
const video = (args) => run(process.env.ITSADEMO_FFMPEG || 'ffmpeg', ['-nostdin','-y',...args]);
const probe = file => JSON.parse(run('ffprobe', ['-show_streams','-of','json',file])).streams;
const clip = (key, label, start = 0, end) => ({key,label,start,end});
function account(key) {
  return clip(key+'-workspace','Connected accounts',0,268);
}
function analytics(key) {
  return clip(key+'-workspace','Channel analytics',287);
}
function compose(key) {
  // Cut out the upload wait and keep the actual selected asset and confirmation.
  const [before,after,end] = {tiktok:[392,585,658],draft:[397,615,711],meta:[469,515,618]}[key];
  return [clip(key+'-compose','Choose destination and write',0,before),
          clip(key+'-compose','Attach test clip',after,end)];
}
function deliver(key) {
  const label = key==='draft' ? 'Send to TikTok' : 'Publish';
  return [clip(key+'-submit',label,key==='linkedin'?36:0,{linkedin:484,tiktok:295,draft:300,meta:500}[key]),
          clip(key+'-receipt',key==='draft'?'Sent to drafts':'Published receipt')];
}
// Only use the post-authentication portion of the supervised take.
const pageTake = 'linkedin-supervised-1797295424763';
const googleTake = 'google-supervised-1797309103544';
const cuts = {
  '01-LinkedIn':[clip('linkedin-workspace','LinkedIn connection menu',0,125),
    clip(pageTake,'Select the WizeWorks Page',1276,1386),
    clip(pageTake,'Confirm account choices',1397,1630),
    clip(pageTake,'RocketEase starts syncing',1630,1750),
    clip('linkedin-health','Verify Page after sync'),
    clip('linkedin-rewrite','Write the Page update'),...deliver('linkedin'),
    clip('linkedin-comment','Page update and public comment',35),analytics('linkedin'),
    clip('linkedin-reply','Reply from LinkedIn Inbox',0,538),
    clip('linkedin-sent','Verify Sent status',63)],
  '02-TikTok':[clip('tiktok-workspace','Connect menu',0,125),
    {...clip('tiktok-supervised-1797294676696','Returned account picker · still',0,1),hold:149},
    clip('tiktok-workspace','Connected creator',125,268),analytics('tiktok'),...compose('tiktok'),
    clip('tiktok-panel','Creator, privacy and disclosures'),...deliver('tiktok'),
    ...compose('draft'),clip('draft-delivery','Choose draft delivery'),...deliver('draft'),
    clip('tiktok-list','Filtered RocketEase Posts')],
  '03-Google':[clip('google-login','Sign-in entry'),
    clip(googleTake,'Google account selection',125,239),
    clip(googleTake,'Return to RocketEase',239,365),
    clip(googleTake,'Connect YouTube',682,797),
    // Adjacent ranges retain every frame through consent and return.
    clip(googleTake,'Choose WizeWorks',797,921),
    clip(googleTake,'Google verification warning',921,1009),
    clip(googleTake,'YouTube permissions and approval',1009,1161),
    clip(googleTake,'Add the WizeWorks channel',1161,1285),
    clip(googleTake,'Sync the channel',1285,1375),
    clip('yt-overview','Verify channel health',0,160),
    clip('yt-attach','YouTube title and destination',24,255),
    clip('yt-attach','Attach the test video',504,655),
    clip('yt-publish','Publish to WizeWorks',24,200),
    clip('yt-proof','YouTube Published receipt'),
    clip('yt-reply','Reply in RocketEase Inbox',0,522),
    clip('yt-sent','Verify Sent status',60),
    clip('yt-confirm','Public playback and reply'),
    clip('yt-overview','Channel report · no metrics yet',162),
    clip('google-workspace','Business Profile setup',245,394),
    clip('google-workspace','GA4 setup',402)],
  '04-Meta':[clip('meta-workspace','Meta connection menu',0,125),
    clip('fb-add','Select the WizeWorks Facebook Page',0,161),
    clip('fb-add','Add only the selected Page',211,318),
    clip('fb-add','RocketEase starts syncing',338,455),
    clip('fb-overview','Facebook and Instagram health',0,191),
    clip('fb-publish','Facebook post and first comment',0,500),
    clip('fb-proof','Facebook Published receipt'),
    ...[...compose('meta'),...deliver('meta')].map(item=>({...item,label:'Instagram · '+item.label})),
    clip('fb-reply','Reply from Facebook Inbox',0,543),
    clip('fb-sent','Verify Facebook Sent status',60),
    clip('fb-confirm','Post, comment and reply on Facebook'),
    clip('meta-public','Comment on separate Inbox test Reel',86),
    clip('meta-reply','Reply from Instagram Inbox',0,545),
    clip('meta-sent','Verify Instagram Sent status',60),
    clip('fb-overview','Facebook Page analytics',193),{...analytics('meta'),label:'Instagram analytics'}]
};

function filters({key,start,end,hold}) {
  const list = [];
  const box = (x,y,w,h,from=0,to=Infinity,color='0xe1e4e9') => {
    if (from>=end || to<=start) return;
    list.push(`drawbox=x=${x}:y=${y}:w=${w}:h=${h}:color=${color}:t=fill:enable='between(n,${from},${Math.min(end,to)-1})'`);
  };
  if (!['google-login','linkedin-comment','meta-public','fb-confirm','yt-confirm',googleTake].includes(key)) box(10,1012,236,56,0,Infinity,'0x0a0a0a');
  const [network,part] = key.split('-');
  if (key===googleTake) {
    const notes = {
      125:'rocketease-web · Select the Google account.',
      239:'rocketease-web · Return to WizeLens.',
      682:'rocketease-providers · Connect YouTube.',
      797:'Choose the WizeWorks brand account.',
      921:'Google displays the unverified app warning.',
      1161:'youtube.readonly · Add the selected channel.',
      1285:'RocketEase begins syncing YouTube.'
    };
    if (start===125) box(971,466,460,68,0,end,'0x303137');
    if ([239,682,1161,1285].includes(start)) box(8,1010,238,58,0,end,'0x0a0a0a');
    if (start===239) {
      box(740,104,154,44);
      box(432,783,126,23);
      box(1318,631,454,274,0,end,'white');
    }
    if (start===682 || start===1285) box(454,446,148,24);
    if (start===797) {
      for(const y of [414,484,552]) box(973,y,409,62,0,end,'0x303137');
    }
    if (start===1009) {
      // The checkboxes and Continue button are on the right.
      ['YouTube access','youtube.force-ssl','youtube.upload','youtube.readonly','yt-analytics.readonly'].forEach((text,i)=>{
        list.push(`drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='${text}':fontsize=29:fontcolor=${i?'white':'0xa8c7fa'}:x=476:y=${562+46*i}`);
      });
    } else if (notes[start]) {
      list.push(`drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='${notes[start]}':fontsize=34:fontcolor=white:box=1:boxcolor=0x17191c@0.96:boxborderw=14:x=(w-tw)/2:y=h-98`);
    } else throw Error('Review the Google take masks before changing the edit.');
  }
  if (key==='yt-overview') {
    box(456,446,142,24,0,190);
    box(548,406,120,24,230,288);
  }
  if (key==='yt-attach') {
    box(1546,492,139,24);
    box(700,218,662,167,504,547,'white');
    box(535,384,827,563,504,547,'white');
  }
  if (key==='yt-publish') box(1546,418,139,24);
  if (key==='yt-proof') box(1398,472,384,470,0,end,'0xfcfcfc');
  if (key==='yt-confirm') box(1352,143,568,937,0,end,'white');
  if (key==='yt-reply'||key==='yt-sent') {
    const from=part==='reply'?406:0;
    box(876,400,98,22,from);
    box(1634,672,98,22,from);
    box(1108,608,96,22,from);
    box(1428,612,30,28,from);
  }
  if (key==='fb-add') {
    // Omit the scroll between these fixed positions. Mask every unrelated
    // avatar and account name, leaving the selection state visible.
    if (start===0 || start===211) {
      box(647,50,310,26,0,Infinity,'0x222222');
      if (start===0) box(694,158,130,26);
      const rows=start===0?[234,560,670,778,888,996]:[124,232,342,450,558,668,776,886];
      for (const y of rows) {
        box(446,y-4,48,50);
        box(526,y-4,y===996?200:350,28);
      }
    } else if (start===338) box(456,314,142,24);
    else throw Error('Recheck Meta account list masks for a new cut.');
  }
  if (key==='fb-overview') {
    box(456,446,142,22,0,222);
    box(548,406,120,24,267,310);
  }
  if (key==='fb-publish') box(1546,492,136,22);
  if (key==='fb-proof') box(1398,472,384,470,0,end,'0xfcfcfc');
  if (key==='fb-confirm') {
    // Keep only Chrome's address bar and the public WizeWorks post dialog.
    const cover=(x,y,w,h)=>box(x,y,w,h,0,end,'0x0c0c0d');
    cover(0,88,602,992);
    cover(1304,88,616,992);
    cover(602,88,702,30);
    cover(602,942,702,138);
    box(78,10,32,22,0,end,'0x3b3b3b');
    for(const [line,text] of ['pages_manage_engagement','Verify the WizeWorks reply on Facebook.'].entries()){
      list.push(`drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='${text}':fontsize=${line?38:30}:fontcolor=white:box=1:boxcolor=0x141519@0.96:boxborderw=12:x=(w-tw)/2:y=${954+line*46}`);
    }
  }
  if (key==='fb-reply'||key==='fb-sent') {
    const from=part==='reply'?420:0;
    box(876,400,98,22,from);
    box(1634,672,98,22,from);
    box(1076,630,96,22,from);
    box(1428,634,30,28,from);
  }
  if (key==='linkedin-health') box(456,446,142,20);
  if (key===pageTake) {
    // Masks follow the two stable positions of the scrolled account list.
    // Keep the checkboxes and WizeWorks Page identity visible throughout.
    const first=start===1276;
    if (first || start===1397) {
      if (first) box(550,160,128,24);
      const rows=first?[234,452,560,670,778,888,996]:[252,360,470,578,688,796,906];
      for(const y of rows) {
        box(446,y-5,48,50);
        box(526,y-3,330,27);
      }
      const lines=first?['rw_organization_admin','Select the WizeWorks Page.']:
        ['rw_organization_admin','Review the accounts and','confirm the selection.'];
      const y=440;
      box(1190,y,640,lines.length*52+48,0,Infinity,'0x1b1d23');
      lines.forEach((line,i)=>list.push(`drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='${line}':fontsize=${i?34:28}:fontcolor=white:x=1220:y=${y+28+i*52}`));
    } else if (start===1630) {
      box(454,244,154,24);
      list.push("drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='RocketEase checks the Page permissions.':fontsize=32:fontcolor=white:box=1:boxcolor=0x17191c@0.96:boxborderw=14:x=(w-tw)/2:y=h-98");
    } else throw Error('Review the LinkedIn masks before changing the edit.');
  }
  if (key==='tiktok-supervised-1797294676696') {
    // No provider permissions screen appeared. Hold one real picker frame
    // after masking the TikTok sign-in identifier and workspace owner.
    box(542,158,330,26);
    list.push("drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='Account picker still · WizeWorks is selected after TikTok returns.':fontsize=32:fontcolor=white:box=1:boxcolor=0x17191c@0.96:boxborderw=14:x=(w-tw)/2:y=h-98");
  }
  if (['meta','linkedin'].includes(network) && ['reply','sent'].includes(part)) {
    const from=part==='reply'?(network==='linkedin'?395:430):0;
    box(876,400,98,22,from);   // Assignee
    box(1634,672,98,22,from);  // Contact sidebar
    box(network==='linkedin'?1090:1076,630,96,22,from);  // Sender
    box(1428,634,30,28,from);  // Initials
  }
  if (part==='workspace') {
    box(456,446,142,20,0,network==='google'?398:283);
    if (network!=='google') box(548,376,120,22,301,381);
  }
  const member = (y,from,to) => box(1546,y,136,24,from,to);
  if (part==='compose') {
    const [shift,close] = {tiktok:[357,616],draft:[363,667],meta:[433,569]}[network];
    box(398,300,1364,74,0,shift);
    member(552,0,shift);
    member(456,shift);
    // Hide the remaining four columns and every row below the first tile.
    if (start>0) {
      box(700,218,660,168,start,close,'white');
      box(536,384,824,562,start,close,'white');
    }
  }
  if (part==='rewrite') member(456);
  if (part==='panel'||part==='delivery') box(1546,88,136,324,0,35);
  if (part==='submit') {
    const transition = {linkedin:397,tiktok:209,meta:410,draft:213}[network];
    if (network==='linkedin') {
      box(1546,88,136,394,345,357);
      member(456,357,transition);
    } else member(382,0,transition);
    box(1398,472,384,470,transition-2,end,'0xfcfcfc');
  }
  if (part==='receipt') box(1398,472,384,470,0,end,'0xfcfcfc');
  // Small editorial label in Chrome's unused tab strip. Leave the URL intact.
  const label = key==='google-workspace'?'SETUP ONLY   /   CONSENT PENDING':'REVIEW DRAFT';
  list.push(`drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='${label}':fontsize=17:fontcolor=0xe7e8ee:x=1690-tw:y=10`,
    `trim=start_frame=${start}:end_frame=${end}`,'setpts=PTS-STARTPTS');
  if (hold) list.push('tpad=stop_mode=clone:stop='+hold);
  return list.join(',');
}

mkdirSync(root+'/edit',{recursive:true});
const manifest = {};
const fingerprints = {};
for (const item of Object.values(cuts).flat()) {
  const file = 'parts/'+item.key+'.mp4';
  const [s,...others] = probe(file);
  item.end ??= Number(s.nb_frames);
  if (s.width!==1920 || s.height!==1080 || s.r_frame_rate!=='30/1'||others.length ||
      !(item.end<=Number(s.nb_frames) && item.start<item.end)) throw Error('Unexpected source '+file);
  fingerprints[file] = createHash('sha256').update(readFileSync(root+'/'+file)).digest('hex');
}
const lock = root+'/edit/sources.json';
if (!existsSync(lock)) writeFileSync(lock,JSON.stringify(fingerprints,null,2),{flag:'wx'});
const known = JSON.parse(readFileSync(lock));
for (const [name,hash] of Object.entries(fingerprints)) {
  if (known[name] && known[name]!==hash) throw Error('Check mask positions for changed recording '+name);
}
writeFileSync(lock,JSON.stringify({...known,...fingerprints},null,2));
for (const [name,items] of Object.entries(cuts)) {
  const lines = [];
  let frames = 0;
  manifest[name] = [];
  for (const item of items) {
    const {key,label,start,end} = item;
    const part = name+'-'+lines.length+'.mp4';
    const filter = filters(item);
    const signature = createHash('sha256').update(filter+fingerprints['parts/'+key+'.mp4']).digest('hex');
    const cache = root+'/edit/'+part+'.sha256';
    if (!existsSync(cache) || !existsSync(root+'/edit/'+part) || readFileSync(cache,'utf8')!==signature) {
      video(['-i','parts/'+key+'.mp4','-vf',filter,'-an','-c:v','libx264','-threads','6','-preset','veryfast',
        '-crf','15','-pix_fmt','yuv420p','edit/'+part]);
      writeFileSync(cache,signature);
    }
    lines.push("file '"+part+"'");
    const length=end-start+(item.hold ?? 0);
    manifest[name].push({label,frame:frames,frames:length});
    frames+=length;
  }
  writeFileSync(root+'/edit/'+name+'.ffconcat',lines.join('\n')+'\n');
  video(['-f','concat','-safe','0','-i','edit/'+name+'.ffconcat','-c','copy','-movflags','+faststart',name+'.mp4']);
  const [s] = probe(name+'.mp4');
  if (Number(s.nb_frames)!==frames) throw Error('Lost frames in '+name);
  video(['-xerror','-i',name+'.mp4','-f','null','-']);
  console.log(name,frames,'frames decoded',s.duration,'s');
}
writeFileSync(root+'/chapters.json',JSON.stringify(manifest,null,2)+'\n');
