import { createHash } from 'node:crypto'
import { mkdir,writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { render } from './email/templates.mjs'
import { setTimeout as wait } from 'node:timers/promises'

// Only the development entry point reads provider credentials. Tests and
// embedded previews default to a private directory, never a public mailbox.
export function providers(env) {
  const {GOOGLE_CLIENT_ID:clientId,GOOGLE_CLIENT_SECRET:clientSecret,
    RESEND_API_KEY:key,ITSADEMO_MAIL_FROM:from}=env
  if (!!clientId!==!!clientSecret) throw Error('Set both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.')
  if (!!key!==!!from) throw Error('Set both RESEND_API_KEY and ITSADEMO_MAIL_FROM.')
  return {
    google:clientId?{clientId,clientSecret}:undefined,
    send:key?async({to,subject,text,html,idempotencyKey,attachments})=>{
      const response=await fetch('https://api.resend.com/emails',{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
        headers:{Authorization:'Bearer '+key,'Content-Type':'application/json',
          ...(idempotencyKey?{'Idempotency-Key':idempotencyKey}:{})},
        body:JSON.stringify({from,to:[to],subject,text,html,attachments})
      })
      if (!response.ok) throw Object.assign(Error('Mail delivery failed.'),{status:response.status})
    }:undefined
  }
}

// deliver(kind,to,data) renders any template in email/templates.mjs and
// sends it. Without a provider it saves the text and HTML under
// folder/mail/ instead. Calling the mailer with a kind gives Better Auth's
// verify and reset senders.
export function mailer(origin,folder,send) {
  const directory=join(folder,'mail')
  async function deliver(kind,to,data,idempotencyKey) {
    const still=Buffer.isBuffer(data.image) && ['recording','ready'].includes(kind)
    const attachments=still?[{filename:'recording.jpg',content_id:'recording-still',
      content_type:'image/jpeg',content:data.image.toString('base64')}]:undefined
    const {subject,html,text}=render(kind,{origin,...data,image:still?'cid:recording-still':data.image})
    if (send) {
      if (idempotencyKey) {
        // Retry the identical message, including its preview URL, on a transient failure.
        for (let attempt=0;;attempt++) {
          try {return await send({to,subject,text,html,idempotencyKey,attachments})}
          catch (error) {
            if (attempt>=2 || (error.status && error.status<500 && error.status!==429)) throw error
            await wait(1000*2**attempt)
          }
        }
      }
      // Avoid making a reset response depend on the recipient's delivery time.
      void send({to,subject,text,html}).catch(()=>console.error('ItsaDemo! could not deliver an account email. Check mail settings.'))
      return
    }
    await mkdir(directory,{recursive:true,mode:0o700})
    const id=createHash('sha256').update(to).digest('hex').slice(0,16)
    await writeFile(join(directory,kind+'-'+id+'.txt'),'To: '+to+'\n'+text+'\n',{mode:0o600})
    const preview=still?html.replace('src="cid:recording-still"','src="data:image/jpeg;base64,'+attachments[0].content+'"'):html
    await writeFile(join(directory,kind+'-'+id+'.html'),preview,{mode:0o600})
  }
  const account=kind=>async({user,token})=>
    deliver(kind,user.email,{name:user.name,url:origin+'/#'+kind+'='+encodeURIComponent(token)})
  return Object.assign(account,{deliver})
}
