// Writes every email, with sample data, to platform/.local/mail-preview/ so
// you can open them in a browser. Run: npm run mail:preview --prefix platform
import { mkdir,writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { render,templates } from './templates.mjs'

const origin='https://studio.itsademo.app'
const sample={name:'Sam Rivera',origin}
const urls={verify:origin+'/#verify=eyJhbGciOiJIUzI1NiJ9.sample-token',reset:origin+'/#reset=sample-token'}

const folder=fileURLToPath(new URL('../.local/mail-preview/',import.meta.url))
await mkdir(folder,{recursive:true})
for (const kind of Object.keys(templates)) {
  const {html,text}=render(kind,{...sample,url:urls[kind]})
  await writeFile(join(folder,kind+'.html'),html)
  await writeFile(join(folder,kind+'.txt'),text)
}
console.log('Wrote '+Object.keys(templates).length+' emails to '+folder)
