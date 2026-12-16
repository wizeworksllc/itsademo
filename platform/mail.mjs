import { createHash } from 'node:crypto'
import { mkdir,writeFile } from 'node:fs/promises'
import { join } from 'node:path'

// Only the development entry point reads provider credentials. Tests and
// embedded previews default to a private directory, never a public mailbox.
export function providers(env) {
  const {GOOGLE_CLIENT_ID:clientId,GOOGLE_CLIENT_SECRET:clientSecret,
    RESEND_API_KEY:key,ITSADEMO_MAIL_FROM:from}=env
  if (!!clientId!==!!clientSecret) throw Error('Set both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.')
  if (!!key!==!!from) throw Error('Set both RESEND_API_KEY and ITSADEMO_MAIL_FROM.')
  return {
    google:clientId?{clientId,clientSecret}:undefined,
    send:key?async({to,subject,text})=>{
      const response=await fetch('https://api.resend.com/emails',{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
        headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
        body:JSON.stringify({from,to:[to],subject,text})
      })
      if (!response.ok) throw Error('Mail delivery failed.')
    }:undefined
  }
}

export function mailer(origin,folder,send) {
  const directory=join(folder,'mail')
  return kind=>async({user,token})=>{
    const verify=kind==='verify'
    const subject=verify?'Verify your ItsaDemo! email':'Reset your ItsaDemo! password'
    const link=origin+'/#'+kind+'='+encodeURIComponent(token)
    const text=[subject,'',link,'','This link expires in '+(verify?'one hour':'15 minutes')+'.',
      'If you didn’t request this, you can ignore this message.'].join('\n')
    const to=user.email
    if (send) {
      // Avoid making a reset response depend on the recipient's delivery time.
      void send({to,subject,text}).catch(()=>console.error('ItsaDemo! could not deliver an account email. Check mail settings.'))
      return
    }
    await mkdir(directory,{recursive:true,mode:0o700})
    const id=createHash('sha256').update(to).digest('hex').slice(0,16)
    await writeFile(join(directory,kind+'-'+id+'.txt'),'To: '+to+'\n'+text+'\n',{mode:0o600})
  }
}
