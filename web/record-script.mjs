import { loadScenario } from '../src/scenario.js'
import { record } from '../src/run.js'

// Use the same CLI capture and frame timing for local, paired and managed takes.
export async function recordScript(mode,onEvidence,onScene,{launchBrowser,restrictPage,preparedStart}={}) {
  const profile=mode.includes('profile')
  let report
  const spec = await loadScenario('demo.json')
  const starts=[]
  const intro=spec.presentation?.title?72:0
  await record(spec, 'movie.mp4', {
    profile, window:mode.endsWith('-window'), onEvidence:(file,manifest)=>{
      report=manifest
      onEvidence(file,manifest)
    },
    deviceSite:mode.startsWith('device') ? new URL(spec.steps[0].url).origin : undefined,
    onSceneTime:ms=>starts.push(intro+Math.round(ms*30/1000)),
    onScene,launchBrowser,restrictPage,preparedStart
  })
  // Only store frame numbers. The author's lines stay in the saved Studio version.
  const end=Math.round(report.output.seconds*30)-(spec.presentation?.outro?60:0)
  return {starts,end}
}
