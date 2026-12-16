import { writeFile } from 'node:fs/promises'
import { renderAssembly } from '../web/local-assembly.mjs'

const report=await renderAssembly({workspace:true,preview:process.argv[2]==='preview'})
await writeFile('report.json',JSON.stringify(report),{flag:'wx',mode:0o600})
