import { createServer } from 'node:http'
import { createReadStream } from 'node:fs'
import { stat, readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { localTakes } from './local-takes.mjs'
import { sharedVideo } from './local-shares.mjs'

const types = {
  '.json': 'application/json; charset=utf-8',
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.mjs': 'text/javascript',
  '.png': 'image/png', '.woff2': 'font/woff2', '.mp4': 'video/mp4'
}
const assets = new Map([
  ['/watch','public/player.html'], ['/embed','public/player.html'],
  ['/', 'public/index.html'], ['/workspace', 'public/local-workspace.html'], ['/your-ai', 'public/your-ai.html'],
  ['/site-connections','public/site-connections.html'],
  ['/recording-storage','public/recording-storage.html'],
  ['/recorder','public/recorder.html'], ['/recorder-privacy','public/recorder-privacy.html'],
  ['/privacy','public/privacy.html'], ['/terms','public/terms.html'], ['/icon-512.png','../images/favicon-512.png'],
  ['/forma.itsademo.json','public/forma.itsademo.json'],
  ['/logo.png', '../images/logo-full.png'], ['/favicon.png', '../images/favicon-128.png'],
  ['/mark.png', '../images/logo-mark.png']
])
for (const file of ['forma.html', 'showcase.mp4', 'base.css', 'site.css', 'local-workspace.css',
  'site-connections.css','site-connections.mjs',
  'frame-1.png','frame-6.png','frame-11.png','guide.mp4','your-ai.css','your-ai.mjs',
  'review.mjs', 'sample-review.mjs', 'review.css', 'evidence.mjs', 'feedback.mjs',
  'brands.css','brands.mjs','brand-kit.mjs',
  'record.css','record.mjs','profiles.mjs','history.mjs','history.css',
  'share.mjs','share.css','player.mjs','player.css',
  'mask-plan.mjs','masks.mjs','masks.css',
  'cut-plan.mjs','assembly.mjs','assembly.css','title-card.mjs','join-preview.mjs',
  'saved-cuts.mjs','saved-cuts.css','cut-preview.mjs','cut-playback.mjs','chapter-reuse.mjs',
  'chapter-selection.mjs','backup-plan.mjs','backup.mjs',
  'sequence.mjs','sequence.css','replacement.mjs','replacement.css','replacement-timing.mjs',
  'mix-plan.mjs','mixer.mjs','mixer.css',
  'annotation-plan.mjs','annotations.mjs','annotations.css',
  'camera-plan.mjs','camera.mjs','camera.css',
  'caption-plan.mjs','captions.mjs','captions.css','follow-edits.mjs',
  'ui.mjs', 'site.mjs', 'local-workspace.mjs', 'editor.mjs', 'download.mjs', 'model.mjs']) assets.set('/' + file, 'public/' + file)
for (const font of ['inter-400', 'inter-500', 'inter-700', 'montserrat-700', 'montserrat-800']) {
  const [family, weight] = font.split('-')
  assets.set('/' + font + '.woff2',
    `../node_modules/@fontsource/${family}/files/${family}-latin-${weight}-normal.woff2`)
}

export function start(port = 4174, recorder) {
  const server = createServer(async (req, res) => {
    // The standalone website keeps its own editor and local project library.
    if (req.url.split('?')[0] === '/studio') {
      res.writeHead(302, {Location:'/workspace'})
      return res.end()
    }
    if (req.url.startsWith('/studio-api/')) return takes(req,res)
    if (req.url.startsWith('/view/')) return sharedVideo(req,res,server.address()?.port)
    const end = status => { res.writeHead(status); res.end() }
    const file = assets.get(req.url.split('?')[0])
    if (!file) return end(404)
    if (!['GET', 'HEAD'].includes(req.method)) return end(405)
    const path = fileURLToPath(new URL(file, import.meta.url))
    let size
    try { size = (await stat(path)).size } catch { return end(404) }
    res.setHeader('Content-Type', types[extname(path)])
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    const ancestors = req.url.split('?')[0] === '/embed' ? "'self' http://127.0.0.1:* http://localhost:*" : "'none'"
    if (file==='public/player.html') res.setHeader('X-Robots-Tag','noindex, nofollow')
    res.setHeader('Content-Security-Policy',
      "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors "+ancestors+"; style-src 'self' 'unsafe-inline'; form-action 'self'" +
      (file === 'public/forma.html' ? "; script-src 'self' 'unsafe-inline'" : ''))
    if(file==='public/local-workspace.html'){
      try {
        const shell=await readFile(path,'utf8')
        const dialogs=await readFile(new URL('public/production-dialogs.html',import.meta.url),'utf8')
        const body=Buffer.from(shell.replace('<!-- dialogs -->',()=>dialogs))
        res.setHeader('Content-Length',body.length)
        return res.end(req.method==='HEAD'?undefined:body)
      } catch { return end(500) }
    }
    let from = 0, to = size - 1
    const range = req.headers.range
    res.setHeader('Accept-Ranges', 'bytes')
    if (range) {
      const parts = /^bytes=(\d+)-(\d*)$/.exec(range)
      if (parts) {
        from = Number(parts[1])
        if (parts[2]) to = Math.min(to, Number(parts[2]))
      }
      if (!parts || from > to) {
        res.setHeader('Content-Range', 'bytes */' + size)
        return end(416)
      }
      res.setHeader('Content-Range', `bytes ${from}-${to}/${size}`)
    }
    res.setHeader('Content-Length', to - from + 1)
    res.writeHead(range ? 206 : 200)
    if (req.method === 'HEAD') return res.end()
    const stream = createReadStream(path, { start: from, end: to })
    stream.on('error', () => res.destroy()).pipe(res)
    res.on('close', () => stream.destroy())
  })
  const takes = localTakes(server,recorder)
  return server.listen(port, '127.0.0.1')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = start(process.env.PORT ? Number(process.env.PORT) : undefined)
  for (const signal of ['SIGINT','SIGTERM']) process.once(signal, () => server.close())
  server.on('listening', () => console.log('ItsaDemo!   http://127.0.0.1:' + server.address().port))
}

