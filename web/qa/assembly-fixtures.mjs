import { randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdir,writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describeOutput } from '../../src/evidence.js'

export const key=()=>randomBytes(32).toString('hex')
export const dir=id=>join('web/.local/takes',id)
export const ff=(...args)=>execFileSync(process.env.ITSADEMO_FFMPEG || 'ffmpeg',['-v','error',...args],{windowsHide:true,maxBuffer:8000000})
export async function fixture(example,filter='') {
  const take=key()
  await mkdir(dir(take),{recursive:true})
  const path=join(dir(take),'movie.mp4')
  const args=example?['-i','web/public/showcase.mp4']:['-f','lavfi','-i','color=c=black:s=640x360:r=30:d=4'+filter]
  ff(...args,'-f','lavfi','-i','sine=frequency=440:duration=4','-map','0:v','-map','1:a','-t','4','-r','30','-c:v','libx264','-c:a','aac',path)
  const output=await describeOutput(path,4),at=Date.now(),finishedAt=new Date(at).toISOString()
  await writeFile(join(dir(take),'report.json'),JSON.stringify({kind:'supervised',origin:'https://studio.invalid',events:[],finishedAt,status:'complete',output}))
  await writeFile(join(dir(take),'status.json'),JSON.stringify({phase:'complete',mode:'supervise',movie:true,report:true}))
  return {run:{take,at,video:output.sha256,status:'complete',manual:true,seconds:4},
    clip:{take,sha256:output.sha256,finishedAt,first:15,last:104,title:'Product tour',mute:false}}
}
