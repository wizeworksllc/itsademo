import { layout,plain } from './kit.mjs'

// One entry per email the platform sends. A template turns data into words and
// blocks; kit.mjs owns the look. To add an email, add an entry here and a
// sample in preview.mjs, then wire the sender.
//
// RULE: every email must also be on the "ItsaDemo email mockups" canvas
// (https://claude.ai/artifact/8HKVHeMoymfAciyEKLN9LE), so there is always a
// picture of each one. Mock a new or changed email up there first and build it
// only after the owner approves the look. Then run `npm run mail:preview`,
// screenshot it at 680 and 375 px wide, and put both on the canvas.
//
// Every template gets {name, origin}. name may be empty. origin is Studio's.

const firstName=name=>String(name ?? '').trim().split(/\s+/)[0].slice(0,40)
const greeting=name=>firstName(name)?'Hi '+firstName(name)+',':'Hi there,'
const links=origin=>[['itsademo.app','https://itsademo.app'],['Open Workspace',origin+'/workspace']]
const quoted=project=>'“'+String(project).slice(0,80)+'”'

// 134 -> "2 min 14 s" and "02:14".
function length(seconds) {
  const total=Math.max(1,Math.round(seconds)),m=Math.floor(total/60),s=total%60
  return {words:(m?m+' min ':'')+s+' s',clock:String(m).padStart(2,'0')+':'+String(s).padStart(2,'0')}
}
// Recipients' time zones are unknown, so times are UTC. -> "Dec 16, 2026 · 17:42 UTC"
const when=ms=>new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'short',day:'numeric',year:'numeric'}).format(ms)+' · '+
  new Intl.DateTimeFormat('en-GB',{timeZone:'UTC',hour:'2-digit',minute:'2-digit'}).format(ms)+' UTC'

const reasons={
  storage:['Not enough video storage','The export needs more space than this workspace has left.'],
  interrupted:['Export stopped','The renderer stopped before the export finished.'],
  failed:['Export stopped','The renderer couldn’t finish this export.']
}
const takeReasons={
  storage:['Not enough video storage','This workspace had no space left to save the take.'],
  interrupted:['Recording stopped','The cloud browser stopped before the take finished.'],
  blocked:['Blocked by the recorder','The page asked for something outside what this recording may open.'],
  failed:['Recording stopped','A step in the script couldn’t finish.']
}
const jobLabel=job=>'JOB '+String(job).slice(0,8).toUpperCase()

export const templates={
  verify:({name,url,origin})=>({
    subject:'Verify your email. You’re almost on cue.',
    preheader:'One click confirms it’s you. Then your workspace is ready.',
    hero:{scene:'SCENE 01 · TAKE 01',clock:'00:00:59',headline:{lines:['You’re almost','on'],accent:'cue.'},
      lede:'One click confirms your email. Then your private workspace opens, ready for your first take.',
      timeline:{at:0.88,steps:[{label:'Sign up',done:true},{label:'Verify',current:true},{label:'Record'}]}},
    greeting:greeting(name),
    blocks:[{type:'p',text:'Thanks for joining ItsaDemo! Confirm this is your email address, and we’ll open your private workspace.'},
      {type:'buttons',primary:{label:'Verify my email',url,icon:'play'},chip:'Expires in 1 hour'},
      {type:'fallback',url}],
    note:'Didn’t sign up? You can ignore this email. Nobody can use the account until this link is clicked.',
    why:'You got this email because this address was used to sign up at itsademo.app.',
    links:links(origin)
  }),
  reset:({name,url,origin})=>({
    subject:'Reset your ItsaDemo! password',
    preheader:'Pick a new password. This link works for 15 minutes.',
    hero:{scene:'SCENE 02 · TAKE 02',clock:'00:15:00',headline:{lines:['Let’s do','another'],accent:'take.'},
      lede:'Pick a new password and you’re back on set. Your projects and recordings stay just as you left them.',
      timeline:{at:0.5,steps:[{label:'Request',done:true},{label:'New password',current:true},{label:'Back on set'}]}},
    greeting:greeting(name),
    blocks:[{type:'p',text:'Someone asked to reset the password for your ItsaDemo! account. If it was you, choose a new one below.'},
      {type:'buttons',primary:{label:'Choose a new password',url,icon:'play'},chip:'Expires in 15 minutes'},
      {type:'fallback',url}],
    note:'Didn’t ask for this? Ignore this email. Your password stays the same, and nobody else can use this link.',
    why:'You got this email because a password reset was asked for this address at itsademo.app.',
    links:links(origin)
  }),
  welcome:({name,origin})=>({
    subject:'Welcome to ItsaDemo! You’re on air.',
    preheader:'Your workspace is ready. Here’s how to make your first demo.',
    hero:{scene:'SCENE 01 · ACTION',clock:'00:00:00',headline:{lines:['You’re'],accent:'on air.',size:52,own:true},
      lede:'Your email is confirmed and your workspace is ready. Make your first demo in a few minutes.',
      timeline:{at:1,steps:[{label:'Sign up',done:true},{label:'Verify',done:true},{label:'Record',current:true}]}},
    greeting:greeting(name),
    blocks:[{type:'p',text:'Welcome to ItsaDemo! Here’s the quickest way to your first demo:'},
      {type:'steps',items:[['Script it','Write the steps in plain words: open the page, click, type, pause.'],
        ['Record it','ItsaDemo! drives a real browser and captures every step, on cue.'],
        ['Polish and share','Add a voice, captions and callouts. Then export an MP4.']]},
      {type:'buttons',primary:{label:'Open my workspace',url:origin+'/workspace',icon:'play'}},
      {type:'callout',kicker:'BONUS',title:'Let your AI direct.',
        text:'Connect Claude or another AI to ItsaDemo! over MCP. Then ask it to script and record demos for you.',
        link:{label:'Set it up',url:'https://itsademo.app/your-ai'}}],
    why:'You got this email because you created an ItsaDemo! account.',
    links:links(origin)
  }),
  // {project, seconds, finished (ms), url: where the export opens in Workspace,
  //  image?: the public preview picture}
  ready:({name,origin,project,seconds,finished,url,image,visibility='Private · Workspace only'})=>{
    const time=length(seconds)
    return {
      subject:'Your demo is ready: '+String(project).slice(0,60),
      preheader:'That’s a wrap. '+time.words+', ready to watch and share.',
      hero:{scene:'RENDER COMPLETE',clock:time.clock,poster:{title:project,length:time.clock,url,image},
        headline:{lines:['That’s a'],accent:'wrap.'},
        lede:quoted(project)+' is rendered and ready. Watch it, download the MP4, or share it with your team.',
        timeline:{at:1,steps:[{label:'Record',done:true},{label:'Render',done:true},{label:'Share',current:true}]}},
      greeting:greeting(name),
      blocks:[{type:'p',text:'Your export of '+quoted(project)+' finished rendering. Here are the details:'},
        {type:'details',rows:[['Project',project],['Visibility',visibility],['Length',time.words],['Format','MP4 video'],['Finished',when(finished)]]},
        {type:'buttons',primary:{label:'Watch your demo',url,icon:'play'}}],
      note:'Want to change something? Open the project in Workspace, edit your cuts, and export again. Earlier exports stay in the project.',
      why:'You got this email because an export you started at itsademo.app finished.',
      links:links(origin)
    }
  },
  // {project, job (id), reason: storage | interrupted | failed, finished (ms), retry, url}
  failed:({name,origin,project,job,reason,finished,retry,url})=>{
    const [title,text]=reasons[reason]??reasons.failed
    const storage=reason==='storage'
    return {
      subject:'Your export didn’t finish: '+String(project).slice(0,60),
      preheader:storage?'There wasn’t enough video storage. Your project is safe.':'Cut! Your project is safe. Try again in one click.',
      pill:'CUT',
      hero:{scene:'RENDER STOPPED',clock:'JOB '+String(job).slice(0,8).toUpperCase(),
        headline:{lines:['Cut! Let’s run','that'],accent:'again.'},
        lede:quoted(project)+' didn’t finish exporting. Your project is safe, and nothing was lost.',
        timeline:{at:0.5,steps:[{label:'Record',done:true},{label:'Render',failed:true,current:true},{label:'Share'}]}},
      greeting:greeting(name),
      blocks:[{type:'p',text:'Your export of '+quoted(project)+' didn’t finish. Here is what happened:'},
        {type:'status',title,text,meta:'JOB '+String(job).slice(0,8).toUpperCase()+' · '+when(finished).toUpperCase()},
        {type:'p',text:storage?'Free some space in Storage & trash, then export again.':
          'Most stops are short hiccups. Try the export again. If it stops again, open the project in Workspace and check your cuts.'},
        {type:'buttons',primary:{label:storage?'Free up space':'Try the export again',url:retry,icon:storage?undefined:'retry'},
          secondary:{label:'Open in Workspace',url}}],
      note:'Your project, recordings and earlier exports are safe. Nothing was deleted.',
      why:'You got this email because an export you started at itsademo.app stopped.',
      links:links(origin)
    }
  },
  // A completed cloud take. {project, seconds, finished (ms),
  //  url: the take in Workspace, studio: the project in Workspace, image?}
  recording:({name,origin,project,seconds,finished,url,studio,image,visibility='Private · Workspace only'})=>{
    const time=length(seconds)
    return {
      subject:'Your recording is ready: '+String(project).slice(0,60),
      preheader:'Got the shot. '+time.words+' recorded in the cloud, ready to review.',
      hero:{scene:'TAKE RECORDED',clock:time.clock,poster:{title:project,length:time.clock,url,image},
        headline:{lines:['Got the'],accent:'shot.'},
        lede:quoted(project)+' was recorded in the cloud. Review the take, then cut it into your demo.',
        timeline:{at:1,steps:[{label:'Script',done:true},{label:'Record',done:true},{label:'Edit',current:true}]}},
      greeting:greeting(name),
      blocks:[{type:'p',text:'Your cloud recording of '+quoted(project)+' finished. Here are the details:'},
        {type:'details',rows:[['Project',project],['Visibility',visibility],['Length',time.words],['Recorded on','Cloud browser'],['Finished',when(finished)]]},
        {type:'buttons',primary:{label:'Review the take',url,icon:'play'},secondary:{label:'Open in Workspace',url:studio}}],
      note:'Next: open Assemble to trim the take, add a voice and captions, and export an MP4.',
      why:'You got this email because a cloud recording you started at itsademo.app finished.',
      links:links(origin)
    }
  },
  // {project, job (id), reason: storage | interrupted | blocked | failed,
  //  finished (ms), live: the take used a live site, url: the project in Workspace}
  recordingFailed:({name,origin,project,job,reason,finished,live,url})=>{
    const [title,text]=takeReasons[reason]??takeReasons.failed
    const storage=reason==='storage'
    return {
      subject:'Your recording didn’t finish: '+String(project).slice(0,60),
      preheader:storage?'There wasn’t enough video storage. Your script is safe.':'Cut! Your script is safe. Check it, then record again.',
      pill:'CUT',
      hero:{scene:'TAKE STOPPED',clock:jobLabel(job),
        headline:{lines:['Cut! Take it','from the'],accent:'top.'},
        lede:quoted(project)+' didn’t finish recording. Your script and earlier takes are safe.',
        timeline:{at:0.5,steps:[{label:'Script',done:true},{label:'Record',failed:true,current:true},{label:'Edit'}]}},
      greeting:greeting(name),
      blocks:[{type:'p',text:'Your cloud recording of '+quoted(project)+' didn’t finish. Here is what happened:'},
        {type:'status',title,text,meta:jobLabel(job)+' · '+when(finished).toUpperCase()},
        {type:'p',text:storage?'Free some space in Storage & trash, then record again.':
          'Open the project in Workspace and check the step where it stopped. Most stops come from a step that waited for something that never appeared.'},
        ...(live?[{type:'p',text:'This take used a live site. Check what it already changed there before you record again.'}]:[]),
        {type:'buttons',primary:{label:storage?'Free up space':'Open the project',url,icon:storage?undefined:'retry'}}],
      note:'Your script, earlier takes and exports are safe. Nothing was deleted.',
      why:'You got this email because a cloud recording you started at itsademo.app stopped.',
      links:links(origin)
    }
  }
}

// Returns {subject, html, text} for one kind of email.
export function render(kind,data,options) {
  const make=templates[kind]
  if (!make) throw Error('Unknown email: '+kind)
  const email=make(data)
  return {subject:email.subject,html:layout(email,options),text:plain(email)}
}
