// Served as /record.mjs in workspace Studio. Local Studio keeps its own
// recorder and never receives a workspace token or source file.
import { ProjectMovie } from './evidence.mjs'

let api,items,media
export function connectMedia(post,sources,video) {
  api=post
  items=sources
  media=video
}
export async function request(take,action,body,approved,signal) {
  const item=items.get(take)
  if (!item) throw Error('Recording unavailable in this project.')
  const {run,record,version}=item
  if (action==='movie') return new ProjectMovie(media(record.id),record.checksum)
  if (!item.info) {
    const info=await api('assembly/info',{take,checksum:record.checksum},signal)
    version.draft=info.draft
    run.at=Date.parse(info.report.finishedAt)
    item.info=info
  }
  if (action==='report') return item.info.report
  if (action==='clip-info' && body.sha256===record.checksum) return item.info.details
  throw Error('Recording information unavailable.')
}
export function previewAssembly({clips,mix,captions},signal) {
  return api('assembly/preview',{clips,mix,captions},signal,true)
}
export function importAudio() {throw Error('Local audio imports are available in standalone Studio.')}
