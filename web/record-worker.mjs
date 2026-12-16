// A single local take, in a fresh process so stopping it cannot affect other CLI runs.
import { recordScript } from './record-script.mjs'
import { supervise } from '../src/supervise.js'
import { scrub } from '../src/evidence.js'
import { readFile, writeFile } from 'node:fs/promises'

const mode = process.argv[2]
const profile = mode.includes('profile')
const manual = mode === 'supervise'
function safeError(message) {
  if (mode==='audio-import') return 'Choose a playable MP3, WAV or M4A up to one hour long. Check FFmpeg and local disk space.'
  if (message==='audio') return 'An audio file is missing or has changed. Replace it in Audio mix and try again.'
  if (mode==='import') {
    if (message==='limits') return 'Choose an MP4 with video up to 4K and one hour long.'
    if (message==='oversize') return 'The editing copy exceeds 256 MiB. Try a shorter or lower-resolution MP4.'
    return 'Could not read this MP4. Choose a playable, unprotected video and check FFmpeg and FFprobe.'
  }
  if (mode === 'assemble' || mode === 'preview') return 'Could not verify the assembly. Check the source videos, frame ranges and FFmpeg installation.'
  if (mode === 'mask') return 'The masked copy could not be verified. Check the original MP4, frame ranges and FFmpeg installation.'
  if (manual) return 'Supervised capture failed. Close other dedicated Chrome windows and check the Windows capture setup.'
  if (profile && /launchPersistentContext|user data directory|profile.*(?:use|lock)|SingletonLock/i.test(message))
    return 'Chrome could not open the saved profile. Close all its dedicated windows and try again.'
  return scrub(message).slice(0,600)
}
let report
const notify = update => { if (process.connected) process.send(update) }
try {
  notify({ phase:'preparing' })
  const onEvidence = (_file, manifest) => {
    report = {...manifest}
    if (report.error) report.error = safeError(report.error)
    if (!manual) {
      const scenario = { name:manifest.scenario.name, sha256:manifest.scenario.sha256 }
      report.scenario = scenario
    }
  }
  if (mode==='audio-import') {
    const {importAudio}=await import('./local-audio.mjs')
    notify({phase:'rendering'})
    report=await importAudio()
  } else if (mode==='import') {
    const {importMovie}=await import('./local-import.mjs')
    notify({phase:'rendering'})
    report=await importMovie()
  } else if (mode==='assemble' || mode==='preview') {
    const {renderAssembly} = await import('./local-assembly.mjs')
    notify({phase:'rendering'})
    report = await renderAssembly({preview:mode==='preview'})
  } else if (mode==='mask') {
    const {renderMasks} = await import('./local-masks.mjs')
    notify({phase:'rendering'})
    report = await renderMasks()
  } else if (manual) {
    const {url} = JSON.parse(await readFile('site.json','utf8'))
    await supervise(url,'movie.mp4',{onEvidence})
  } else {
    const timing=await recordScript(mode,onEvidence,step=>notify({phase:'recording',scene:step.index}))
    report.sceneTiming=timing
  }
} catch (err) {
  notify({ error:safeError(err.message) })
  process.exitCode = 1
} finally {
  if (report) await writeFile('report.json',JSON.stringify(report,null,2)+'\n',{flag:'wx'})
  process.disconnect()
}
