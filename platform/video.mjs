import { pipeline } from 'node:stream/promises'

function interval(range,length) {
  const match=/^bytes=(\d*)-(\d*)$/i.exec(range)
  if (!match || !(match[1] || match[2])) return null
  const start=match[1]?Number(match[1]):Math.max(0,length-Number(match[2]))
  const end=match[1] && match[2]?Math.min(length-1,Number(match[2])):length-1
  return start<=end?[start,end]:null
}

export async function sendVideo(req,res,movie,filename) {
  const {length,checksum}=movie
  const etag='"'+checksum+'"'
  const headers={'Content-Type':'video/mp4','Accept-Ranges':'bytes',ETag:etag,
    'Cache-Control':'private, no-store','Cross-Origin-Resource-Policy':'same-origin',
    'X-Content-Type-Options':'nosniff'}
  if (filename) headers['Content-Disposition']='attachment; filename="'+filename+'"'
  const range=req.method==='GET' && (!req.headers['if-range'] || req.headers['if-range']===etag)
    && req.headers.range
  const bounds=range?interval(range,length):[0,length-1]
  if (!bounds) {
    res.writeHead(416,{...headers,'Content-Range':'bytes */'+length,'Content-Length':0})
    return res.end()
  }
  const [start,end]=bounds
  headers['Content-Length']=end-start+1
  if (range) headers['Content-Range']='bytes '+start+'-'+end+'/'+length
  if (req.method==='HEAD') {
    res.writeHead(200,headers)
    return res.end()
  }
  // Surface a failure on the first block before committing HTTP headers.
  const blocks=movie.read(start,end)
  const first=await blocks.next()
  res.writeHead(range?206:200,headers)
  await pipeline(async function*() {
    yield first.value
    yield* blocks
  },res)
}
