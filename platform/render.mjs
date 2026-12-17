import { readFile,writeFile } from 'node:fs/promises'
import { describeOutput } from '../src/evidence.js'
import { redactMovie } from '../src/redact.js'
import { validatePlan } from '../web/public/mask-plan.mjs'
import { renderAssembly } from '../web/local-assembly.mjs'
import { probe } from '../web/local-masks.mjs'
import { pipeline } from 'node:stream/promises'
import { unpack,result } from './render-io.mjs'

async function renderMasked() {
  const plan=validatePlan(JSON.parse(await readFile('masks.json','utf8')))
  const matches=info=>['width','height','frames'].every(key=>info[key]===plan[key])
  if (!matches(await probe('source.mp4',true))) throw Error('Mask plan does not match this source.')
  await redactMovie('source.mp4','masks.json','movie.mp4',{mp4Only:true})
  const copy=await probe('movie.mp4',true)
  if (!matches(copy) || copy.audio) throw Error('Invalid masked output.')
  return {kind:'masked',status:'complete',audio:false,frames:copy.frames,output:await describeOutput('movie.mp4',copy.frames/30)}
}

const stdio=process.argv[2]==='--stdio'
const kind=stdio?await unpack(process.stdin,'.'):process.argv[2]
const report=kind==='probe'?await probe('source.mp4',true):kind==='mask'?await renderMasked():
  kind==='browser'?await (await import('./browser-render.mjs')).renderBrowser():
  await renderAssembly({workspace:true,preview:kind==='preview'})
if (stdio) await pipeline(result(report,'.'),process.stdout)
else await writeFile('report.json',JSON.stringify(report),{flag:'wx',mode:0o600})
