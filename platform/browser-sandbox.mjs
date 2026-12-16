import { createHash } from 'node:crypto'
import { mkdir,readFile,writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const source='https://raw.githubusercontent.com/moby/profiles/seccomp/v0.3.0/seccomp/default.json'
const sha='6416b47770785a41ac59073cdc77d9fe98517df2799dc83ef207e622de3053f6'
const dir=new URL('./.local/',import.meta.url)
const base=new URL('moby-seccomp-0.3.0.json',dir)
const path=fileURLToPath(new URL('chromium-seccomp-v1.json',dir))

// Start from the pinned Moby default. Only permit the additional namespace
// combinations used by the Chromium sandbox on Linux x64 and arm64.
function profile(bytes) {
  if (createHash('sha256').update(bytes).digest('hex')!==sha) throw Error('Unexpected Docker profile checksum.')
  const config=JSON.parse(bytes)
  const user=0x10000000,pid=0x20000000,net=0x40000000,namespaceMask=0x7e020000
  const allow=(name,args=[])=>config.syscalls.push({names:[name],action:'SCMP_ACT_ALLOW',args,
    includes:{arches:['amd64','arm64']}})
  for (const valueTwo of [user,pid,user|pid|net])
    allow('clone',[{index:0,op:'SCMP_CMP_MASKED_EQ',value:namespaceMask,valueTwo}])
  allow('unshare',[{index:0,op:'SCMP_CMP_EQ',value:user}])
  // Chromium chroots inside its new user namespace. The outer process
  // retains no capabilities, including CAP_SYS_CHROOT.
  allow('chroot')
  return JSON.stringify(config)
}

export async function sandboxPath() {
  try {
    if ((await readFile(path,'utf8'))===profile(await readFile(base))) return path
  } catch {}
  throw Error('Missing or changed Chromium sandbox profile. Run npm run build:record --prefix platform.')
}

if (process.argv[1]===fileURLToPath(import.meta.url)) {
  await mkdir(dir,{recursive:true})
  let bytes=await readFile(base).catch(error=>{
    if (error.code!=='ENOENT') throw error
  })
  if (!bytes) {
    const response=await fetch(source,{redirect:'error',signal:AbortSignal.timeout(30000)})
    if (!response.ok) throw Error('Could not download the pinned Docker profile.')
    bytes=Buffer.from(await response.arrayBuffer())
    profile(bytes)
    await writeFile(base,bytes,{flag:'wx'})
  }
  await writeFile(path,profile(bytes))
}
