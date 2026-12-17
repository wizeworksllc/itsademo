// Shared by the submitting browser tab and the disposable recording process.
// Only public keys, counters and sealed messages cross the API. The transport
// still requires authenticated, trusted endpoints and HTTPS outside loopback.
const utf8=new TextEncoder()
const algorithm={name:'ECDH',namedCurve:'P-256'}
export function encode(data) {
  if (typeof Buffer!=='undefined' && Buffer.isBuffer(data)) return data.toString('base64')
  const bytes=new Uint8Array(data)
  if (bytes.toBase64) return bytes.toBase64()
  if (typeof Buffer!=='undefined') return Buffer.from(bytes).toString('base64')
  let text=''
  for (let i=0;i<bytes.length;i+=16384) text+=String.fromCharCode(...bytes.subarray(i,i+16384))
  return btoa(text)
}
export const decode=value=>Uint8Array.fromBase64?Uint8Array.fromBase64(value):Uint8Array.from(atob(value),c=>c.charCodeAt(0))

export async function endpoint() {
  const pair=await crypto.subtle.generateKey(algorithm,false,['deriveKey'])
  const publicKey=encode(await crypto.subtle.exportKey('raw',pair.publicKey))
  return {publicKey,async connect(peer,revision,role) {
    const remote=await crypto.subtle.importKey('raw',decode(peer),algorithm,false,[])
    const key=await crypto.subtle.deriveKey({name:'ECDH',public:remote},pair.privateKey,
      {name:'AES-GCM',length:256},false,['encrypt','decrypt'])
    let sent=0,received=0
    const parameters=(direction,seq,iv)=>({name:'AES-GCM',iv,additionalData:utf8.encode(JSON.stringify([revision,direction,seq]))})
    return {
      async seal(data) {
        const iv=crypto.getRandomValues(new Uint8Array(12)),seq=++sent
        const encrypted=await crypto.subtle.encrypt(parameters(role,seq,iv),key,utf8.encode(JSON.stringify(data)))
        return {seq,iv:encode(iv),box:encode(encrypted)}
      },
      async open({seq,iv,box}) {
        if (!Number.isSafeInteger(seq) || seq<=received || (role==='screen' && seq!==received+1))
          throw Error('Stale private message.')
        const plain=await crypto.subtle.decrypt(parameters(role==='screen'?'input':'screen',seq,decode(iv)),key,decode(box))
        received=seq
        return JSON.parse(new TextDecoder().decode(plain))
      }
    }
  }}
}
