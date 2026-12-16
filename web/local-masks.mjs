import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { validatePlan } from './public/mask-plan.mjs'
import { redactMovie } from '../src/redact.js'
import { describeOutput,version } from '../src/evidence.js'

const root = fileURLToPath(new URL('./.local/takes/',import.meta.url))
const exec = promisify(execFile)

export async function probe(path,mp4Only=false) {
  const {stdout} = await exec(process.env.ITSADEMO_FFPROBE || 'ffprobe',[
    '-v','error','-show_entries','stream=codec_type,width,height,nb_frames,r_frame_rate,avg_frame_rate,start_time:stream_side_data=rotation',
    '-of','json',...(mp4Only?['-protocol_whitelist','file','-f','mov']:[]),path
  ],{windowsHide:true,timeout:30000})
  const streams = JSON.parse(stdout).streams
  const video = streams.find(s=>s.codec_type==='video')
  if (video?.r_frame_rate!=='30/1' || video.avg_frame_rate!=='30/1' || Number(video.start_time)!==0 ||
      !Number.isSafeInteger(+video.nb_frames) || !(+video.nb_frames>0) || video.side_data_list?.some(s=>s.rotation))
    throw Error('Unsupported recording format.')
  return {width:video.width,height:video.height,frames:+video.nb_frames,audio:streams.some(s=>s.codec_type==='audio')}
}

export async function maskSource(id,sha256,allowMasked=false) {
  if (typeof id!=='string' || !/^[0-9a-f]{64}$/.test(id) || typeof sha256!=='string' || !/^[0-9a-f]{64}$/.test(sha256))
    throw Error('Invalid source.')
  const dir = join(root,id)
  const [state,report] = await Promise.all(['status.json','report.json'].map(async name=>JSON.parse(await readFile(join(dir,name),'utf8'))))
  if (state.phase!=='complete' || !state.movie || report.status!=='complete' ||
      !['run','supervised','imported',...(allowMasked?['masked']:[])].includes(report.kind) || report.output?.sha256!==sha256)
    throw Error('Original recording required.')
  return {...await probe(join(dir,'movie.mp4')),sha256,finishedAt:report.finishedAt,kind:report.kind}
}

export async function prepareMasks(input) {
  const plan = validatePlan(input.plan)
  const source = await maskSource(input.source,plan.sha256)
  if (['width','height','frames'].some(k=>plan[k]!==source[k])) throw Error('Mask plan does not match the source.')
  return [['source.json',JSON.stringify({id:input.source,finishedAt:source.finishedAt})],
    ['masks.json',JSON.stringify(plan)]]
}

export async function renderMasks() {
  const {id,finishedAt} = JSON.parse(await readFile('source.json','utf8'))
  const plan = validatePlan(JSON.parse(await readFile('masks.json','utf8')))
  const original = await maskSource(id,plan.sha256)
  if (original.finishedAt!==finishedAt) throw Error('The source recording changed.')
  const startedAt = new Date().toISOString()
  // The CLI verifies the original bytes before processing the inclusive frame ranges.
  await redactMovie(join(root,id,'movie.mp4'),'masks.json','movie.mp4')
  const output = await probe('movie.mp4')
  if (output.audio || output.frames!==plan.frames) throw Error('Unexpected output streams.')
  return {itsademo:version,kind:'masked',status:'complete',startedAt,finishedAt:new Date().toISOString(),
    source:{sha256:plan.sha256,finishedAt},plan,fps:30,audio:false,
    output:await describeOutput('movie.mp4',plan.frames/30)}
}
