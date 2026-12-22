// AI stores check that we own the MCP host. Each one fetches a file with a
// public code. The names are fixed, so a typing mistake stops the start.
const known=['openai-apps-challenge','google-connected-apps','glama.json']

export function storeProofs(raw) {
  let given
  try { given=JSON.parse(raw || '{}') } catch {}
  if (!given || typeof given!=='object' || Array.isArray(given)) throw Error('ITSADEMO_STORE_PROOFS must be a JSON object.')
  const files=new Map()
  for (const [name,body] of Object.entries(given)) {
    if (!known.includes(name)) throw Error('ITSADEMO_STORE_PROOFS accepts only '+known.join(', ')+'.')
    if (!body) throw Error('ITSADEMO_STORE_PROOFS has no code for '+name+'.')
    files.set('/.well-known/'+name,typeof body==='string'?body:JSON.stringify(body))
  }
  // True when the request was for one of these files.
  return (req,res)=>{
    const body=files.get(req.url)
    if (body===undefined || !['GET','HEAD'].includes(req.method)) return false
    res.writeHead(200,{'Content-Type':(/^\s*\{/.test(body)?'application/json':'text/plain')+'; charset=utf-8',
      'Cache-Control':'public, max-age=300','X-Content-Type-Options':'nosniff'})
    res.end(req.method==='HEAD'?undefined:body)
    return true
  }
}
