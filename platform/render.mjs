import { writeFile } from 'node:fs/promises'
import { renderAssembly } from '../web/local-assembly.mjs'
import { probe } from '../web/local-masks.mjs'

const report=process.argv[2]==='probe'?await probe('source.mp4',true):
  await renderAssembly({workspace:true,preview:process.argv[2]==='preview'})
await writeFile('report.json',JSON.stringify(report),{flag:'wx',mode:0o600})
