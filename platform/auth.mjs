import { randomBytes } from 'node:crypto'
import { readFile,writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { betterAuth } from 'better-auth'
import { getMigrations } from 'better-auth/db/migration'
import { fromNodeHeaders,toNodeHandler } from 'better-auth/node'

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

export async function accounts(origin,folder) {
  const secret=await signingKey(folder)
  const db=new DatabaseSync(join(folder,'accounts.sqlite'))
  try {
    db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;')
    const auth=betterAuth({
      appName:'ItsaDemo!',baseURL:origin,secret,database:db,trustedOrigins:[origin],
      advanced:{cookiePrefix:'itsademo_'+new URL(origin).port,ipAddress:{ipAddressHeaders:['x-itsademo-peer']}},
      emailAndPassword:{enabled:true,minPasswordLength:12,maxPasswordLength:128},
      rateLimit:{enabled:true,window:60,max:60},
      telemetry:{enabled:false}
    })
    const migration=await getMigrations(auth.options)
    await migration.runMigrations()
    return {
      handle:toNodeHandler(auth),
      async user(req) {
        const session=await auth.api.getSession({headers:fromNodeHeaders(req.headers)})
        if (session) return {id:session.user.id,name:session.user.name,email:session.user.email}
      },
      close:()=>db.close()
    }
  } catch (e) {db.close();throw e}
}
