// Writes every email, with sample data, to platform/.local/mail-preview/ so
// you can open them in a browser. Run: npm run mail:preview --prefix platform
import { mkdir,writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { render,templates } from './templates.mjs'

const origin='https://studio.itsademo.app'
const space='5b0f1a2c-0000-4000-8000-000000000001',project='5b0f1a2c-0000-4000-8000-000000000002'
const job='7f3a21c0-0000-4000-8000-000000000003'
const studio=origin+'/workspace#'+space+'/'+project
const common={name:'Sam Rivera',origin}
export const samples={
  verify:{...common,url:origin+'/#verify=eyJhbGciOiJIUzI1NiJ9.sample-token'},
  reset:{...common,url:origin+'/#reset=sample-token'},
  welcome:common,
  ready:{...common,project:'Onboarding walkthrough',seconds:134,finished:Date.UTC(2026,11,16,17,42),url:studio+'/review/'+job,
    image:origin+'/preview/sample-poster-sample-poster-sample-poster-12.jpg'},
  failed:{...common,project:'Onboarding walkthrough',job,reason:'interrupted',finished:Date.UTC(2026,11,16,17,42),
    retry:origin+'/workspace/tools#'+space+'/'+project+'/assemble',url:studio+'/review/'+job},
  recording:{...common,project:'Onboarding walkthrough',seconds:12.7,finished:Date.UTC(2026,11,16,17,42),
    url:studio+'/review/'+job,studio:studio+'/edit',image:origin+'/preview/sample-poster-sample-poster-sample-poster-12.jpg'},
  recordingFailed:{...common,project:'Onboarding walkthrough',job,reason:'failed',live:true,
    finished:Date.UTC(2026,11,16,17,42),url:studio+'/edit'}
}

if (process.argv[1]===fileURLToPath(import.meta.url)) {
  const folder=fileURLToPath(new URL('../.local/mail-preview/',import.meta.url))
  await mkdir(folder,{recursive:true})
  for (const kind of Object.keys(templates)) {
    const {html,text}=render(kind,samples[kind])
    await writeFile(join(folder,kind+'.html'),html)
    await writeFile(join(folder,kind+'.txt'),text)
  }
  console.log('Wrote '+Object.keys(templates).length+' emails to '+folder)
}
