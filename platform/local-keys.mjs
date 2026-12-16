import { randomBytes } from 'node:crypto'
import { mkdir,writeFile } from 'node:fs/promises'

const folder=new URL('./.local/',import.meta.url)
await mkdir(folder,{recursive:true,mode:0o700})
for (const role of ['admin','app']) {
  try {
    await writeFile(new URL('postgres-'+role+'.key',folder),randomBytes(32).toString('hex'),{flag:'wx',mode:0o600})
  } catch (error) {if (error.code!=='EEXIST') throw error}
}
