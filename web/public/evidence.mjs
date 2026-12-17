import { actions,toScenario } from './model.mjs'
import { validatePlan } from './mask-plan.mjs'
import { cuts,totalFrames } from './cut-plan.mjs'
import { mixPlan } from './mix-plan.mjs'
import { captionPlan,captionRange } from './caption-plan.mjs'

const sha = value => typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value)
const statuses = ['done','failed','not-run','skipped','partial']
export async function fingerprint(bytes) {
  const digest = await crypto.subtle.digest('SHA-256',bytes)
  return Array.from(new Uint8Array(digest),n => n.toString(16).padStart(2,'0')).join('')
}

// The upload plan already excludes private sign-in. Keep only the labels
// and movie-relative milliseconds needed for navigation, never target data.
export function tabTiming(scenes,seconds) {
  const invalid=()=>{throw Error('Invalid browser recording timing.')}
  if (!Array.isArray(scenes)||!scenes.length||scenes.length>60) invalid()
  let last=0,count=0
  return scenes.map(({name,steps})=>{
    if (typeof name!=='string'||name.length>90||!Array.isArray(steps)||!steps.length||steps.length>100) invalid()
    return {name,steps:steps.map(({action,at})=>{
      // Allow the same final-frame tolerance as the browser renderer.
      if (++count>1000||!actions.includes(action)||!Number.isInteger(at)||at<last||
          at>600000||at>seconds*1000+1500) invalid()
      last=at
      return {action,at}
    })}
  })
}

export function checkReport(report) {
  if (report?.kind==='imported') {
    const {source,output}=report
    if (report.status!=='complete' || report.fps!==30 || typeof report.audio!=='boolean' ||
        !sha(source?.sha256) || !sha(output?.sha256) || !Number.isFinite(Date.parse(report.finishedAt)) ||
        ![report.width,report.height,report.frames,source.bytes,output.bytes].every(n=>Number.isSafeInteger(n) && n>0) ||
        !Number.isFinite(output.seconds) || Math.abs(output.seconds-report.frames/30)>.001)
      throw Error('Invalid MP4 import report.')
    if (report.tabTiming!==undefined) tabTiming(report.tabTiming,output.seconds)
    return report
  }
  if (report?.kind==='assembly') {
    mixPlan(report.mix,false)
    const track=captionPlan(report.captions)
    if (track && (!track.burn || track.cues.at(-1).end>report.frames)) throw Error('Invalid caption timing.')
    const clips = cuts(report.clips,false)
    if (report.status!=='complete' || report.fps!==30 || typeof report.audio!=='boolean' ||
        !sha(report.output?.sha256) || !Number.isFinite(Date.parse(report.finishedAt)) ||
        ![report.width,report.height].every(n=>Number.isSafeInteger(n) && n>0) ||
        totalFrames(clips)!==report.frames || !Number.isFinite(report.output.seconds) ||
        Math.abs(report.output.seconds-report.frames/30)>.001) throw Error('Invalid assembly report.')
    return report
  }
  if (report?.kind==='masked') {
    const plan = validatePlan(report.plan)
    if (report.status!=='complete' || report.audio!==false || report.fps!==30 ||
        report.source?.sha256!==plan.sha256 || !sha(report.output?.sha256) ||
        !Number.isFinite(Date.parse(report.source.finishedAt)) || !Number.isFinite(Date.parse(report.finishedAt)) ||
        !Number.isFinite(report.output.seconds) || Math.abs(report.output.seconds-plan.frames/30)>.001)
      throw Error('Invalid masked video report.')
    return report
  }
  if (report?.kind === 'supervised') {
    let site
    try { site = new URL(report.origin) } catch {}
    if (site?.protocol !== 'https:' || site.origin !== report.origin ||
        !['complete','failed','discarded'].includes(report.status) || !Number.isFinite(Date.parse(report.finishedAt)) ||
        !Array.isArray(report.events) || report.events.some(e =>
          !Number.isFinite(e?.at) || e.at < 0 || !['record','pause','waiting','window','note'].includes(e.event) ||
          (e.event === 'pause' && (!Number.isFinite(e.recorded) || e.recorded < 0 || typeof e.reason !== 'string')) ||
          (e.event === 'window' && (!Number.isInteger(e.width) || !Number.isInteger(e.height)))) ||
        (report.status === 'complete' && (!sha(report.output?.sha256) || !Number.isFinite(report.output.seconds) ||
          report.output.seconds <= 0)))
      throw Error('Choose a supervised capture report with an HTTPS origin and capture events.')
    return report
  }
  if (report?.kind !== 'run' || !['complete','partial','failed'].includes(report.status) ||
      !Number.isFinite(Date.parse(report.finishedAt)) || !sha(report.scenario?.sha256) ||
      !Array.isArray(report.steps) || !report.steps.length || report.steps.some(s =>
        !s || typeof s.scene !== 'string' || typeof s.action !== 'string' ||
        !statuses.includes(s.status) || !Number.isSafeInteger(s.step) || s.step < 1 ||
        (s.ms != null && (!Number.isFinite(s.ms) || s.ms < 0))))
    throw Error('Choose a CLI scenario report ending in .run.json with step results and a script hash.')
  return report
}

// Only the local take ID ties a manual capture to a draft. A shared origin
// on an imported report is never sufficient to infer a script match.
export async function matchesTake(report,version,mode,expected,expectedMix,expectedCaptions) {
  if (mode==='import') return checkReport(report).kind==='imported' &&
    version.runs.some(run=>run.imported && run.take && run.at===Date.parse(report.finishedAt) &&
      run.source===report.source.sha256 && run.video===report.output.sha256)
  if (mode==='assemble') return checkReport(report).kind==='assembly' && !!expected &&
    JSON.stringify(captionPlan(report.captions))===JSON.stringify(captionRange(expectedCaptions,0,report.frames)) &&
    JSON.stringify(mixPlan(report.mix,false))===JSON.stringify(mixPlan(expectedMix,false)) &&
    JSON.stringify(cuts(report.clips,false))===JSON.stringify(cuts(expected,false))
  if (mode==='mask') return checkReport(report).kind==='masked' &&
    version.runs.some(run=>run.take && !run.masked && run.video===report.source.sha256 &&
      run.at===Date.parse(report.source.finishedAt))
  if (mode === 'supervise') return checkReport(report).kind === 'supervised' &&
    report.origin === new URL(version.draft.url).origin
  return !!await findVersion(report,[version])
}

export async function findVersion(report,versions) {
  checkReport(report)
  if (report.kind !== 'run') return null
  for (const version of [...versions].reverse()) {
    let script
    try { script = toScenario(version.draft) } catch { continue }
    const bytes = new TextEncoder().encode(JSON.stringify(script,null,2) + '\n')
    if (await fingerprint(bytes) !== report.scenario.sha256.toLowerCase()) continue
    // Validate positions as well as the source digest. Automatically inserted steps
    // and repeated scene names make a simple scene-name lookup ambiguous.
    const refs = script.scenes.flatMap((scene,i) => {
      const offset = scene.steps.length - version.draft.scenes[i].steps.length
      return scene.steps.map(({action},j) => ({
        scene:scene.name, index:i, action, step:j+1, editorStep:j-offset
      }))
    })
    if (refs.length !== report.steps.length || refs.some((ref,i) =>
      ['scene','step','action'].some(k => ref[k] !== report.steps[i][k])))
      throw Error('The reported steps disagree with the saved script. Choose the original CLI report.')
    return {version,refs}
  }
  return null
}

export function remember(version, report, verified = false) {
  const at = Date.parse(report.finishedAt)
  const existing = version.runs.find(run => run.at === at)
  if (existing && (existing.status !== report.status || !!existing.manual !== (report.kind === 'supervised') ||
      !!existing.imported !== (report.kind==='imported') ||
      !!existing.masked !== (report.kind==='masked') ||
      !!existing.assembled !== (report.kind==='assembly') ||
      (existing.video && existing.video !== report.output?.sha256)))
    throw Error('This run conflicts with a previously saved result.')
  const run = existing || { at,status:report.status,seconds:Number(report.output?.seconds)||0 }
  if (report.kind==='assembly') {
    run.assembled = true
    // Only browser history retains the IDs needed to reopen an earlier cut.
    run.clips ??= cuts(version.pendingCuts)
    if (report.mix) run.mix ??= mixPlan(version.pendingMix)
    if (version.pendingCaptions) run.captions ??= structuredClone(version.pendingCaptions)
  } else if (report.kind==='imported') {
    run.imported=true
    run.source=report.source.sha256
  } else if (report.kind === 'masked') run.masked = true
  else if (report.kind === 'supervised') run.manual = true
  else if (report.settings?.profile) run.profile = true
  if (verified) run.video = report.output.sha256
  if (!existing) version.runs.push(run)
  version.runs.sort((a,b) => a.at-b.at)
}

// Workspace playback verifies each requested range on the server. Keep
// independent whole-file verification for imported files and local takes.
export class ProjectMovie {
  constructor(url,checksum) {this.url=url;this.checksum=checksum}
}
export const movieURL=file=>file instanceof ProjectMovie?file.url:URL.createObjectURL(file)
export async function checkSource(report,file) {
  if (file instanceof ProjectMovie) {
    if (sha(file.checksum) && file.checksum===report.output?.sha256) return
    throw Error('The recording no longer matches this clip.')
  }
  const checked=await checkMovie(report,file)
  if (checked!=='Hash matches') throw Error('Cannot verify clip. '+checked)
}

export async function checkMovie(report, file) {
  if (!file) return 'No video selected'
  const out = report?.output
  if (!sha(out?.sha256)) return 'No report checksum'
  if (Number.isFinite(out.bytes) && out.bytes !== file.size) return 'File size mismatch'
  // Web Crypto digests a whole buffer at once. Allow playback without allocating
  // multiple copies of a large movie on the user's device.
  if (file.size > 256 * 1024 * 1024) return 'Over 256 MB · unchecked'
  const digest = await fingerprint(await file.arrayBuffer())
  return digest === out.sha256.toLowerCase() ? 'Hash matches' : 'Hash mismatch'
}

export function offsets(report, duration) {
  const total = report.steps.reduce((sum,s) => sum + (s.ms || 0),0)
  let elapsed = 0
  return report.steps.map(s => {
    const start = elapsed
    elapsed += s.ms || 0
    return total && s.ms && ['done','partial'].includes(s.status) && Number.isFinite(duration)
      ? start / total * duration : null
  })
}
