import { readFile,readdir } from 'node:fs/promises'

// Compare with this process inside the guest. Docker can supply a filter
// before Chromium starts, while the AKS Kata guest reported none.
function fields(status) {
  const count=Number(status.match(/^Seccomp_filters:[ \t]+(\d+)$/m)?.[1])
  const mode=Number(status.match(/^Seccomp:[ \t]+(\d+)$/m)?.[1])
  const pids=status.match(/^NSpid:[ \t]+(\d+(?:[ \t]+\d+)*)$/m)?.[1].split(/\s+/)
  if (!pids || !Number.isSafeInteger(count) || mode!==(count===0?0:2) ||
      !/^NoNewPrivs:[ \t]+1$/m.test(status)) throw Error('Invalid sandbox process state.')
  return {count,depth:pids.length}
}

export function verifyRenderers(launcher,renderers) {
  const base=fields(launcher)
  if (!renderers.length) throw Error('No Chromium renderer found.')
  for (const {args,status} of renderers) {
    const child=fields(status)
    if (args.some(arg=>/^--(no-sandbox|disable-seccomp-filter-sandbox|disable-namespace-sandbox)(=|$)/.test(arg)) ||
        child.count<=base.count || child.depth<=base.depth)
      throw Error('Renderer sandbox verification failed. Filter counts '+base.count+' to '+child.count+
        ', PID namespace depths '+base.depth+' to '+child.depth+'.')
  }
}

export async function verifySandbox(chromium) {
  const launcher=await readFile('/proc/self/status','utf8')
  const browser=await chromium.launch({headless:true,chromiumSandbox:true})
  try {
    const page=await browser.newPage()
    await page.setContent('<h1>Blank sandbox check</h1>')
    const renderers=[]
    for (const id of await readdir('/proc')) {
      if (!/^\d+$/.test(id) || id===String(process.pid)) continue
      const command=await readFile('/proc/'+id+'/cmdline','utf8').catch(()=>'')
      const args=command.split(/[\0\s]+/)
      if (!/chrom(e|ium)/i.test(args[0]) || !args.includes('--type=renderer')) continue
      renderers.push({args,status:await readFile('/proc/'+id+'/status','utf8')})
    }
    verifyRenderers(launcher,renderers)
  } finally {await browser.close()}
}
