import { writeFile } from 'node:fs/promises'
import { renderAssembly } from '../web/local-assembly.mjs'
import { probe } from '../web/local-masks.mjs'
import { pipeline } from 'node:stream/promises'
import { unpack,result } from './render-io.mjs'

const stdio=process.argv[2]==='--stdio'
const kind=stdio?await unpack(process.stdin,'.'):process.argv[2]
const report=kind==='probe'?await probe('source.mp4',true):
  await renderAssembly({workspace:true,preview:kind==='preview'})
if (stdio) await pipeline(result(report,'.'),process.stdout)
else await writeFile('report.json',JSON.stringify(report),{flag:'wx',mode:0o600})
