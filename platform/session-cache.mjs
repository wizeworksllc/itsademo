import { createClient } from '@redis/client'
import { readFile } from 'node:fs/promises'
import { createHmac,createCipheriv,createDecipheriv,randomBytes } from 'node:crypto'

const digest=(key,value)=>createHmac('sha256',key).update(value).digest()

// Derive independent local Redis and encryption keys from a random 256-bit seed.
export async function localCacheKeys() {
  const seed=await readFile(new URL('./.local/cache.key',import.meta.url),'utf8').catch(()=>null)
  if (!/^[a-f0-9]{64}$/.test(seed)) throw Error('Start the optional local cache with npm run cache:up --prefix platform.')
  return {login:digest(seed,'local login').toString('hex'),secret:digest(seed,'local data')}
}

export async function cacheConfig(env,local=false) {
  const {ITSADEMO_CACHE_URL:url,ITSADEMO_CACHE_KEY:key}=env
  if (local) {
    if (url!==undefined || key!==undefined) throw Error('Choose either the local or hosted session cache.')
    const {login,secret}=await localCacheKeys()
    return {socket:{host:'127.0.0.1',port:56379},password:login,secret}
  }
  if (url===undefined && key===undefined) return
  const remote=typeof url==='string'?URL.parse(url):null
  if (!remote || remote.protocol!=='rediss:' || !remote.hostname || !remote.port || !remote.password ||
      !['','/'].includes(remote.pathname) || remote.search || remote.hash || !/^[a-f0-9]{64}$/i.test(key))
    throw Error('Provide a TLS Redis URL with password and port, plus a separate 64-digit hex cache key.')
  try {
    return {socket:{tls:true,host:remote.hostname,port:Number(remote.port),servername:remote.hostname,rejectUnauthorized:true},
      username:remote.username?decodeURIComponent(remote.username):undefined,
      password:decodeURIComponent(remote.password),secret:Buffer.from(key,'hex')}
  } catch {throw Error('Invalid encoding in cache credentials.')}
}

async function limited(start,ms) {
  const signal=AbortSignal.timeout(ms)
  const expired=new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}))
  return Promise.race([start(signal),expired])
}

export async function openCache({secret,...config}) {
  const client=createClient({...config,disableOfflineQueue:true,commandsQueueMaxLength:128,
    socket:{...config.socket,connectTimeout:3000,reconnectStrategy:retries=>Math.min(250*(retries+1),4000)}})
  client.on('error',()=>{}) // Never log connection strings or packet data.
  const stop=()=>{if (client.isOpen) client.destroy()}
  try {
    await limited(async()=>{
      await client.connect()
      await client.ping()
    },6000)
  } catch {
    stop()
    throw Error('Could not connect to the configured session cache.')
  }
  const key=digest(secret,'connection lists v1')
  function name(kind,id) {
    // Only the hint keys need a common hash slot for batched MGET.
    return 'itsademo:'+(kind==='hints'?'{hints}':kind)+':'+digest(secret,kind+':'+id).toString('hex')
  }
  function seal(id,entry) {
    const nonce=randomBytes(12)
    const cipher=createCipheriv('aes-256-gcm',key,nonce)
    cipher.setAAD(Buffer.from(id))
    const data=Buffer.concat([cipher.update(JSON.stringify(entry)),cipher.final()])
    return Buffer.concat([nonce,cipher.getAuthTag(),data]).toString('base64')
  }
  function open(id,box) {
    if (!box || box.length>24000) return
    try {
      const bytes=Buffer.from(box,'base64')
      const decipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12))
      decipher.setAAD(Buffer.from(id))
      decipher.setAuthTag(bytes.subarray(12,28))
      return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString())
    } catch {return}
  }
  async function run(command) {
    try {return await limited(signal=>command(client.withAbortSignal(signal)),2500)}
    catch {throw Object.assign(Error('Private session cache unavailable. Try again.'),{status:503})}
  }
  return {name,seal,open,run,close:stop}
}
