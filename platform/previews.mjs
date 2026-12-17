import { spawn } from 'node:child_process'
import { createHash,randomBytes } from 'node:crypto'
import { createCanvas,loadImage } from '@napi-rs/canvas'

// Private email pictures travel as inline attachments with no public URL.
// For an unlisted public video, the hosted preview uses a separate link:
// - The API cuts it from the verified, stored video. No worker sends it.
// - Its link carries 256 random bits. Only the email holds the link; the
//   database keeps a hash of it.
// - It is served only while its video is completed. Trash or delete the video
//   and the link returns 404.
const width=1200,height=675
const hash=token=>createHash('sha256').update(token).digest('hex')
export const previewPath=/^\/preview\/([A-Za-z0-9_-]{43})\.jpg$/
export const previewLink=(origin,token)=>origin+'/preview/'+token+'.jpg'

// Picks the most typical frame of the first 8 seconds. That skips a blank
// first paint or a flash. Videos are written with +faststart, so ffmpeg
// reads only the start of the stream and then closes it.
export async function grabFrame(blocks,{ffmpeg=process.env.ITSADEMO_FFMPEG || 'ffmpeg',timeout=30000,maxBytes=256<<20}={}) {
  const child=spawn(ffmpeg,['-v','error','-t','8','-i','pipe:0','-vf',
    `fps=3,thumbnail=24,scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}`,
    '-frames:v','1','-f','image2pipe','-c:v','png','pipe:1'],{windowsHide:true,stdio:['pipe','pipe','pipe']})
  const timer=setTimeout(()=>child.kill('SIGKILL'),timeout)
  const out=[],errors=[]
  child.stdout.on('data',bytes=>out.push(bytes))
  child.stderr.on('data',bytes=>errors.push(bytes))
  child.stdin.on('error',()=>{})
  const done=new Promise(resolve=>child.on('close',resolve))
  let closed=false
  child.on('close',()=>{closed=true})
  try {
    let sent=0
    for await (const bytes of blocks) {
      if (closed || sent>maxBytes) break
      sent+=bytes.length
      if (!child.stdin.write(bytes)) await Promise.race([new Promise(resolve=>child.stdin.once('drain',resolve)),done])
    }
  } finally {
    child.stdin.end()
    const code=await done
    clearTimeout(timer)
    if (code!==0 || !out.length) throw Error('Could not read a preview frame. '+Buffer.concat(errors).toString().slice(0,200))
  }
  return Buffer.concat(out)
}

// Draws the play button onto the frame, so every mail app shows it the same.
export async function posterImage(frame) {
  const canvas=createCanvas(width,height)
  const g=canvas.getContext('2d')
  g.drawImage(await loadImage(frame),0,0,width,height)
  g.fillStyle='rgba(32,33,36,0.18)'
  g.fillRect(0,0,width,height)
  const x=width/2,y=height/2,r=74
  g.save()
  g.shadowColor='rgba(0,0,0,0.35)'
  g.shadowBlur=36
  g.shadowOffsetY=8
  g.fillStyle='#d92d32'
  g.beginPath()
  g.arc(x,y,r,0,Math.PI*2)
  g.fill()
  g.restore()
  g.fillStyle='#ffffff'
  g.beginPath()
  g.moveTo(x-22,y-32)
  g.lineTo(x+36,y)
  g.lineTo(x-22,y+32)
  g.closePath()
  g.fill()
  return canvas.encode('jpeg',82)
}

export function previews(db,jobs,now=Date.now) {
  async function inline(workspace,id) {
    const movie=await jobs.movie(workspace,id)
    const bytes=await posterImage(await grabFrame(movie.read()))
    if (bytes.length>1024*1024) throw Error('Preview too large.')
    return bytes
  }
  return {
    inline,
    // Returns the random part of the picture's link for a completed video, or null.
    async create(workspace,id) {
      const {rows:[job]}=await db.query(`SELECT media_id,share_id FROM jobs WHERE workspace=$1 AND id=$2
        AND state='completed' AND share_id IS NOT NULL AND controller IS NULL`,[workspace,id])
      if (!job) return null
      const image=await inline(workspace,id)
      const token=randomBytes(32).toString('base64url')
      const {rowCount}=await db.query(`INSERT INTO previews(token_hash,workspace,job,media_id,image,created)
          SELECT $1,$2,$3,$4,$5,$6 FROM jobs WHERE id=$3 AND share_id=$7 AND state='completed' FOR UPDATE
          ON CONFLICT (job) DO NOTHING`,[hash(token),workspace,id,job.media_id,image,now(),job.share_id])
      return rowCount?token:null
    },
    async image(token) {
      const {rows:[found]}=await db.query(`SELECT p.image FROM previews p JOIN jobs j
        ON j.id=p.job AND j.workspace=p.workspace AND j.media_id=p.media_id
        WHERE p.token_hash=$1 AND j.state='completed' AND j.share_id IS NOT NULL AND j.controller IS NULL`,[hash(token)])
      return found?.image ?? null
    },
    // Revoking a link invalidates its preview too.
    clean:()=>db.query(`DELETE FROM previews p USING jobs j WHERE j.id=p.job
      AND (j.state<>'completed' OR j.share_id IS NULL OR j.media_id IS DISTINCT FROM p.media_id)`)
  }
}

export function sendPreview(req,res,image) {
  const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
    'Content-Security-Policy':"default-src 'none'",'X-Robots-Tag':'noindex, nofollow'}
  if (!image) {
    res.writeHead(404,headers)
    return res.end()
  }
  // Mail apps fetch through their own image proxies, from other sites.
  res.writeHead(200,{...headers,'Content-Type':'image/jpeg','Content-Length':image.length,
    'Cross-Origin-Resource-Policy':'cross-origin'})
  res.end(req.method==='HEAD'?undefined:image)
}
