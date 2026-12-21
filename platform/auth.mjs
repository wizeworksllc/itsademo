import { createHmac,randomBytes } from 'node:crypto'
import { readFile,writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { betterAuth } from 'better-auth'
import { fromNodeHeaders,toNodeHandler } from 'better-auth/node'
import { mailer } from './mail.mjs'
import { mcpAddresses,oauthPlugins,resourceMetadata,tokenGrant } from './oauth.mjs'

async function signingKey(folder) {
  if (process.env.BETTER_AUTH_SECRET) {
    if (process.env.BETTER_AUTH_SECRET.length<32) throw Error('Use at least 32 characters for BETTER_AUTH_SECRET.')
    return process.env.BETTER_AUTH_SECRET
  }
  const path=join(folder,'auth.key')
  try { await writeFile(path,randomBytes(48).toString('hex'),{flag:'wx',mode:0o600}) }
  catch (e) { if (e.code!=='EEXIST') throw e }
  const key=await readFile(path,'utf8')
  if (!/^[0-9a-f]{96}$/.test(key)) throw Error('Invalid local Better Auth key.')
  return key
}

export async function accounts(db,origin,folder,{google,send,onPasswordReset,clientMetadata,mcpOrigin}={}) {
  const resources=mcpAddresses(origin,mcpOrigin)
  const secret=await signingKey(folder)
  const mail=mailer(origin,folder,send)
  // A welcome is a courtesy: never let it fail a sign-up or a verification.
  const welcome=user=>mail.deliver('welcome',user.email,{name:user.name})
    .catch(()=>console.error('ItsaDemo! could not prepare a welcome email.'))
  const auth=betterAuth({
    appName:'ItsaDemo!',baseURL:origin,secret,database:db,trustedOrigins:[origin],
    advanced:{cookiePrefix:'itsademo_'+new URL(origin).port,ipAddress:{ipAddressHeaders:['x-itsademo-peer']}},
    emailAndPassword:{enabled:true,minPasswordLength:12,maxPasswordLength:128,
      requireEmailVerification:true,sendResetPassword:mail('reset'),
      resetPasswordTokenExpiresIn:900,revokeSessionsOnPasswordReset:true,
      // A new password also ends every assistant connection of that person.
      onPasswordReset:onPasswordReset&&(({user})=>onPasswordReset(user))},
    emailVerification:{sendOnSignUp:true,sendOnSignIn:false,expiresIn:3600,
      autoSignInAfterVerification:false,sendVerificationEmail:mail('verify'),
      afterEmailVerification:user=>welcome(user)},
    socialProviders:google?{google:{...google,disableIdTokenSignIn:true}}:{},
    onAPIError:{errorURL:origin+'/auth-error'},
    account:{updateAccountOnSignIn:false},
    databaseHooks:{account:{create:{before:async data=>{
      if (data.providerId==='google') return {data:{...data,accessToken:null,refreshToken:null,idToken:null}}
    }}},
    // Google accounts start verified, so they never pass through verify-email.
    user:{create:{after:async user=>{if (user.emailVerified) await welcome(user)}}}},
    rateLimit:{enabled:true,storage:'database',window:60,max:60},
    telemetry:{enabled:false},
    plugins:oauthPlugins(db,resources,clientMetadata)
  })
  const paths=new Set(['sign-up/email','sign-in/email','sign-out','send-verification-email',
    'verify-email','request-password-reset','reset-password',
    // The signed-in consent page. Other OAuth routes are listed in openOAuth.
    'itsademo/oauth-review','itsademo/oauth-grant','oauth2/consent'])
  if (google) paths.add('sign-in/social')
  return {
    watchKey:createHmac('sha256',secret).update('itsademo/watch/v1').digest(),
    settings:{google:!!google,localMail:!send,mcp:resources[0]},
    deliver:mail.deliver,
    paths,
    // Metadata for MCP clients (RFC 8414 and 9728), and the grant behind a token.
    async metadata(path) {
      if (path.startsWith('/.well-known/oauth-protected-resource'))
        return resourceMetadata(origin,path.endsWith('/mcp')?resources.at(-1):resources[0])
      return await auth.api.getOAuthServerConfig({request:new Request(origin+path,{headers:{accept:'application/json'}}),asResponse:false})
    },
    grant:token=>tokenGrant(auth.api,resources,token),
    handle:toNodeHandler(async request=>{
      const url=new URL(request.url)
      const path=url.pathname.slice('/api/auth/'.length)
      if (request.method==='POST' && (path==='sign-in/social' || path==='verify-email')) {
        const headers=new Headers(request.headers)
        headers.delete('content-length')
        if (path==='verify-email') {
          const {token}=await request.json()
          if (typeof token!=='string' || !token) return new Response(null,{status:400})
          url.searchParams.set('token',token)
          return auth.handler(new Request(url,{headers}))
        }
        // Only the server chooses the provider, scopes and return location.
        await request.text()
        return auth.handler(new Request(url,{method:'POST',headers,
          body:JSON.stringify({provider:'google',callbackURL:origin+'/',disableRedirect:true})}))
      }
      const response=await auth.handler(request)
      // A refused assistant link is not a failed Google sign-in.
      if (path==='oauth2/authorize' && response.headers.get('location')?.startsWith(origin+'/auth-error'))
        return new Response(null,{status:303,headers:{Location:'/#assistant-error'}})
      return response
    }),
    async user(req) {
      const session=await auth.api.getSession({headers:fromNodeHeaders(req.headers)})
      if (session?.user.emailVerified) return {id:session.user.id,name:session.user.name,email:session.user.email}
    }
  }
}
