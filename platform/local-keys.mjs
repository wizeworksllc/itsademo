import { randomBytes,createHash } from 'node:crypto'
import { localCacheKeys } from './session-cache.mjs'
import { mkdir,writeFile } from 'node:fs/promises'

const folder=new URL('./.local/',import.meta.url)
await mkdir(folder,{recursive:true,mode:0o700})
for (const role of ['admin','app']) {
  try {
    await writeFile(new URL('postgres-'+role+'.key',folder),randomBytes(32).toString('hex'),{flag:'wx',mode:0o600})
  } catch (error) {if (error.code!=='EEXIST') throw error}
}
if (process.argv.includes('--cache')) {
  try {
    await writeFile(new URL('cache.key',folder),randomBytes(32).toString('hex'),{flag:'wx',mode:0o600})
  } catch (error) {if (error.code!=='EEXIST') throw error}
  // Redis ACL files expect the SHA-256 fingerprint of the random service key.
  // Never use this format for an account password.
  const {login}=await localCacheKeys()
  const hash=createHash('sha256').update(login).digest('hex')
  const rules='~itsademo:* +ping +client|setinfo +eval +get +set +mget +del +hset +hget +hdel +pexpire +pttl +time'
  await writeFile(new URL('cache.acl',folder),'user default on #'+hash+' '+rules+'\n',{mode:0o600})
}
