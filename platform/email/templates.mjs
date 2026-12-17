import { layout,plain } from './kit.mjs'

// One entry per email the platform sends. A template turns data into words;
// kit.mjs owns the look. To add an email, add an entry here and a sample in
// preview.mjs, then wire the sender.
//
// RULE: every email must also be on the "ItsaDemo email mockups" canvas
// (https://claude.ai/artifact/8HKVHeMoymfAciyEKLN9LE), so there is always a
// picture of each one. Mock a new or changed email up there first and build it
// only after the owner approves the look. Then run `npm run mail:preview`,
// screenshot it at 680 and 375 px wide, and put both on the canvas.
//
// data for every template: {name, url, origin}. name may be empty.

const firstName=name=>String(name ?? '').trim().split(/\s+/)[0].slice(0,40)
const greeting=name=>firstName(name)?'Hi '+firstName(name)+',':'Hi there,'
const links=origin=>[['itsademo.app','https://itsademo.app'],['Open Studio',origin]]

export const templates={
  verify:({name,url,origin})=>({
    subject:'Verify your email. You’re almost on cue.',
    preheader:'One click confirms it’s you. Then your studio is ready.',
    hero:{scene:'SCENE 01 · TAKE 01',clock:'00:00:59',lines:['You’re almost','on'],accent:'cue.',
      lede:'One click confirms your email. Then your private studio opens, ready for your first take.',
      timeline:{at:0.88,steps:[{label:'Sign up',done:true},{label:'Verify',current:true},{label:'Record'}]}},
    greeting:greeting(name),
    paragraphs:['Thanks for joining ItsaDemo! Confirm this is your email address, and we’ll open your private workspace.'],
    action:{label:'Verify my email',url,expires:'Expires in 1 hour'},
    note:'Didn’t sign up? You can ignore this email. Nobody can use the account until this link is clicked.',
    why:'You got this email because this address was used to sign up at itsademo.app.',
    links:links(origin)
  }),
  reset:({name,url,origin})=>({
    subject:'Reset your ItsaDemo! password',
    preheader:'Pick a new password. This link works for 15 minutes.',
    hero:{scene:'SCENE 02 · TAKE 02',clock:'00:15:00',lines:['Let’s do','another'],accent:'take.',
      lede:'Pick a new password and you’re back on set. Your projects and recordings stay just as you left them.',
      timeline:{at:0.5,steps:[{label:'Request',done:true},{label:'New password',current:true},{label:'Back on set'}]}},
    greeting:greeting(name),
    paragraphs:['Someone asked to reset the password for your ItsaDemo! account. If it was you, choose a new one below.'],
    action:{label:'Choose a new password',url,expires:'Expires in 15 minutes'},
    note:'Didn’t ask for this? Ignore this email. Your password stays the same, and nobody else can use this link.',
    why:'You got this email because a password reset was asked for this address at itsademo.app.',
    links:links(origin)
  })
}

// Returns {subject, html, text} for one kind of email.
export function render(kind,data,options) {
  const make=templates[kind]
  if (!make) throw Error('Unknown email: '+kind)
  const email=make(data)
  return {subject:email.subject,html:layout(email,options),text:plain(email)}
}
