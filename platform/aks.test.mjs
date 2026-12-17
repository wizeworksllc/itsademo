import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync,spawn } from 'node:child_process'
import { connect } from 'node:net'
import { randomBytes,randomUUID,createHash } from 'node:crypto'
import { once } from 'node:events'
import { mkdir,mkdtemp,readFile,rm,writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { setTimeout as wait } from 'node:timers/promises'
import { parseAllDocuments } from 'yaml'
import { blank,step,readEditable } from '../web/public/model.mjs'
import { sandboxPath } from './browser-sandbox.mjs'
import { customRevision } from './custom.mjs'
import { livePolicy } from './live-sites.mjs'
import { liveProxy } from './live-proxy.mjs'
import { endpoint } from './private-channel.mjs'
import { controlRelay } from './control-relay.mjs'
import { previewFixture,storeLogin } from './preview-fixture.mjs'
import { storeFixture } from './store-trial.mjs'
import { orchestrator } from './aks-orchestrator.mjs'
import { podAdmission } from './aks-identity.mjs'
import { take } from './aks-browser.mjs'
import { verifyRenderers } from './aks-sandbox.mjs'
import { busyBrowser,checkCluster,render,probes,storeCheck } from '../deploy/aks-recording/control.mjs'

const image='ghcr.io/wizeworksllc/itsademo-record@sha256:'+'1'.repeat(64)

test('public store trial is operator-only and restricted to the unmodified sample',async()=>{
  const options={platform:'a'.repeat(64),record:'b'.repeat(64),ip:'10.0.3.1',kedaLabels:{app:'keda-operator'}}
  const trial=render({...options,training:true})
  const flag=/ITSADEMO_PUBLIC_STORE_TRIAL/
  assert.doesNotMatch(JSON.stringify(render(options).docs),flag)
  assert.match(JSON.stringify(trial.scaled),flag)
  assert.doesNotMatch(JSON.stringify(trial.relay),flag)
  assert.doesNotMatch(JSON.stringify(probes(trial,{ip:options.ip,api:'10.0.0.1',studio:'10.0.1.1',external:'192.0.2.1'})),flag)
  const {draft,id}=customRevision(readEditable(JSON.parse(await readFile(new URL('./examples/live-store.json',import.meta.url)))))
  const origins=[new URL(draft.url).origin]
  const request={draft,revision:id,controller:'preview',live:{origins}}
  assert.ok(storeFixture(request))
  for (const update of [{controller:null},{revision:'0'.repeat(64)},{draft:{url:'https://other.example/'}},
    {live:{origins:['https://other.example']}},{live:{origins:[...origins,'https://other.example']}},
    {live:{origins,signin:['https://example.org']}},{kit:{}}]) assert.ok(!storeFixture({...request,...update}))
})

test('Chromium must add a filter and a PID namespace over the guest baseline',()=>{
  const status=(filters,pids)=>'NSpid:\t'+pids+'\nNoNewPrivs:\t1\nSeccomp:\t'+(filters?2:0)+'\nSeccomp_filters:\t'+filters+'\n'
  const kata=status(0,'1'),docker=status(1,'1')
  const renderer={args:['--type=renderer'],status:status(1,'69\t4\t1')}
  verifyRenderers(kata,[renderer])
  verifyRenderers(docker,[{...renderer,status:status(2,'32\t1')}])
  assert.throws(()=>verifyRenderers(docker,[renderer]))
  assert.throws(()=>verifyRenderers('',[renderer]))
  assert.throws(()=>verifyRenderers(kata,[]))
  assert.throws(()=>verifyRenderers(kata,[{...renderer,args:['--no-sandbox']}]))
  for (const bad of [status(0,'32\t1'),status(1,'32'),renderer.status.replace('Privs:\t1','Privs:\t0'),
    renderer.status.replace('Seccomp:\t2','Seccomp:\t0'),renderer.status.replace('Seccomp_filters','Missing')])
    assert.throws(()=>verifyRenderers(kata,[renderer,{...renderer,status:bad}]))
})

test('stop checks for active browser pods even if the queue looked empty earlier',()=>{
  assert.equal(busyBrowser([]),false)
  const finished=['Succeeded','Failed'].map(phase=>({status:{phase}}))
  assert.equal(busyBrowser(finished),false)
  for (const phase of ['Running','Unknown','Pending',undefined])
    assert.equal(busyBrowser([...finished,{status:{phase}}]),true)
})

test('isolation checks cannot start a real browser job or mount a credential',()=>{
  const options={platform:'a'.repeat(64),record:'b'.repeat(64),ip:'10.0.3.1',kedaLabels:{app:'keda-operator'}}
  const set=render(options)
  assert.throws(()=>render({...options,ip:'203.0.113.1'}))
  assert.throws(()=>render({...options,record:'latest'}))
  assert.doesNotMatch(JSON.stringify(set.docs),/__RELAY_IP__|__BROWSER_DIGEST__|__PLATFORM_DIGEST__/)
  const checks=probes(set,{ip:options.ip,api:'10.0.0.1',studio:'10.0.1.1',external:'192.0.2.1'})
  const storeJob=storeCheck(checks[1])
  assert.equal(storeJob.metadata.name,'store-check')
  assert.equal(checks[1].metadata.name,'sandbox-check')
  assert.equal(storeJob.spec.template.spec.containers[0].workingDir,'/tmp')
  assert.deepEqual(storeJob.spec.template.spec.containers[0].env,[])
  assert.equal(storeJob.spec.backoffLimit,0)
  assert.throws(()=>storeCheck(checks[0]))
  for (const job of [...checks,storeJob]) {
    const pod=job.spec.template.spec
    assert.equal(pod.automountServiceAccountToken,false)
    assert.equal(pod.serviceAccountName,undefined)
    assert.deepEqual(pod.volumes.map(v=>v.name),['scratch'])
    assert.doesNotMatch(JSON.stringify(pod),/secretKeyRef|aks-browser\.mjs|RUNNER_TOKEN/)
  }
  assert.equal(checks[1].spec.template.spec.runtimeClassName,'kata-vm-isolation')
  assert.equal(set.scaled.spec.jobTargetRef.template.spec.serviceAccountName,'browser')
  const aks={provisioningState:'Succeeded',networkProfile:{networkPolicy:'cilium',networkDataplane:'cilium'},
    workloadAutoScalerProfile:{keda:{enabled:true}},agentPoolProfiles:[{name:'recspot',provisioningState:'Succeeded',
      scaleSetPriority:'Spot',spotMaxPrice:0.06,minCount:0,maxCount:1,enableAutoScaling:true,
      workloadRuntime:'KataVmIsolation',osSku:'AzureLinux',vmSize:'Standard_D4ads_v7'}]}
  checkCluster(aks)
  assert.throws(()=>checkCluster({...aks,networkProfile:{networkPolicy:'none'}}))
  for (const update of [{spotMaxPrice:-1},{spotMaxPrice:0.07},{minCount:1},{maxCount:2},{workloadRuntime:'OCIContainer'}])
    assert.throws(()=>checkCluster({...aks,agentPoolProfiles:[{...aks.agentPoolProfiles[0],...update}]}))
})

test('trial template is off by default and keeps runner credentials out of the sandbox and scaler',async()=>{
  const base=new URL('../deploy/',import.meta.url)
  const yaml=await readFile(new URL('aks-recording/trial.yaml',base),'utf8')
  const resources=parseAllDocuments(yaml).map(doc=>{
    assert.deepEqual(doc.errors,[])
    return doc.toJS()
  })
  const get=(kind,name)=>resources.find(item=>item.kind===kind && item.metadata.name===name)
  const relay=get('Deployment','relay').spec
  const job=get('ScaledJob','browser')
  const browser=job.spec.jobTargetRef.template.spec
  assert.equal(relay.replicas,0)
  assert.equal(job.metadata.annotations['autoscaling.keda.sh/paused'],'true')
  assert.deepEqual([job.spec.minReplicaCount,job.spec.maxReplicaCount,job.spec.jobTargetRef.backoffLimit],[0,1,0])
  assert.equal(browser.runtimeClassName,'kata-vm-isolation')
  assert.equal(browser.nodeSelector['kubernetes.azure.com/agentpool'],'recspot')
  assert.equal(browser.automountServiceAccountToken,false)
  assert.equal(browser.restartPolicy,'Never')
  assert.equal(browser.volumes[0].projected.sources[0].serviceAccountToken.audience,'itsademo-recording-relay')
  const worker=browser.containers[0]
  assert.equal(worker.securityContext.readOnlyRootFilesystem,true)
  assert.equal(worker.image,relay.template.spec.containers[0].env.find(e=>e.name==='ITSADEMO_BROWSER_IMAGE').value)
  assert.doesNotMatch(JSON.stringify(job),/RUNNER_TOKEN|secretKeyRef|hostPath|hostNetwork|docker\.sock/)
  assert.deepEqual(get('NetworkPolicy','browser').spec.egress,[
    {to:[{podSelector:{matchLabels:{app:'relay'}}}],ports:[{protocol:'TCP',port:8443}]}])
  assert.doesNotMatch(await readFile(new URL('k8s/kustomization.yaml',base),'utf8'),/aks-recording|trial\.yaml/)
})

test('pod admission checks the audience, pod binding, IP, runtime and digest, then consumes the UID once',async()=>{
  const uid=randomUUID(),name='browser-abc-def',address='10.1.2.3'
  const pod={metadata:{name,uid,ownerReferences:[{kind:'Job',controller:true}]},
    spec:{serviceAccountName:'browser',containers:[{image}],restartPolicy:'Never',
      runtimeClassName:'kata-vm-isolation',automountServiceAccountToken:false,
      nodeSelector:{'kubernetes.azure.com/agentpool':'recspot','kubernetes.azure.com/scalesetpriority':'spot'}},
    status:{phase:'Running',podIP:address}}
  const status={authenticated:true,audiences:['itsademo-recording-relay'],user:{
    username:'system:serviceaccount:itsademo-recording:browser',extra:{
      'authentication.kubernetes.io/pod-name':[name],'authentication.kubernetes.io/pod-uid':[uid]}}}
  let used=false
  const api=async(path,body)=>{
    if (path.endsWith('/tokenreviews')) {
      assert.deepEqual(body.spec.audiences,['itsademo-recording-relay'])
      return {status}
    }
    if (path.endsWith('/pods/'+name)) return pod
    assert.ok(path.endsWith('/itsademo-recording/leases'))
    assert.equal(body.metadata.name,'used-'+uid)
    assert.equal(body.metadata.ownerReferences[0].uid,uid)
    if (used) throw Error('Conflict')
    used=true
  }
  assert.throws(()=>podAdmission('latest',api))
  const admit=podAdmission(image,api)
  for (const [target,key,bad] of [[status,'authenticated',false],[status,'audiences',['wrong']],
    [status.user,'extra',{}],[status.user,'username','other'],[pod.metadata,'uid',randomUUID()],
    [pod.spec,'runtimeClassName','runc'],[pod.spec.containers[0],'image','latest'],[pod.spec,'hostNetwork',true],
    [pod.spec,'automountServiceAccountToken',true]]) {
    const before=target[key]
    target[key]=bad
    await assert.rejects(admit('key',address),/admission/)
    target[key]=before
  }
  await assert.rejects(admit('key','10.1.2.4'),/admission/)
  assert.equal(used,false)
  await admit('key',address)
  await assert.rejects(podAdmission(image,api)('rotated',address),/Conflict/)
})

async function certificate(t) {
  const dir=await mkdtemp(join(tmpdir(),'itsademo-relay-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const key=join(dir,'key.pem'),cert=join(dir,'cert.pem')
  execFileSync('openssl',['req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:P-256',
    '-nodes','-days','1','-subj','/CN=relay.itsademo-recording.svc','-addext',
    'subjectAltName=DNS:relay.itsademo-recording.svc','-keyout',key,'-out',cert],{stdio:'pipe',windowsHide:true})
  return {key:await readFile(key),cert:await readFile(cert)}
}

async function bind(server) {
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  return server.address().port
}

async function until(condition) {
  for (let i=0;i<250;i++) {
    if (await condition()) return
    await wait(20)
  }
  assert.fail('Timed out waiting for the recording state.')
}

async function readRequest(stream) {
  const chunks=[]
  for await (const chunk of stream.iterator({destroyOnReturn:false})) {
    chunks.push(chunk)
    if (chunk.at(-1)===10) return Buffer.concat(chunks)
  }
  assert.fail('Missing request')
}

test('one TLS browser per trial, no claims on polls, verified upload and no replay after loss',{timeout:25000},async t=>{
  const tls=await certificate(t),token=randomBytes(32).toString('hex'),workspace=randomUUID()
  const draft=blank()
  draft.url='https://app.example/start'
  draft.scenes[0].steps=[step('assert','Example','heading')]
  const revision=customRevision(draft),live=livePolicy([],revision,true)
  const job={protocol:2,kind:'record',id:randomUUID(),workspace,target:'managed',device:null,
    project:'studio',revision:revision.id,draft:revision.draft,live:live.id,storage:null,profile:false,lease:randomUUID()}
  let claims=0,backlog=0,queued=false,cancelling=false
  const states=[],uploaded=[],violations=[]
  const packet={suggestions:[]},control=[]
  const api=createServer(async(req,res)=>{
    const chunks=[]
    for await (const chunk of req) chunks.push(chunk)
    const bytes=Buffer.concat(chunks)
    const reply=data=>res.end(JSON.stringify(data))
    if (req.headers.authorization!=='Bearer '+token) violations.push('credential')
    if (req.url.startsWith('/v1/runner/trial/')) {
      if (req.headers['x-recording-workspace']!==workspace) violations.push('scope')
      if (req.url.endsWith('/backlog')) return reply({backlog,private:'hidden'})
      if (req.url.endsWith('/claim')) {
        claims++
        const available=queued
        queued=false
        return reply(available?job:null)
      }
    }
    if (req.headers['x-job-lease']!==job.lease) violations.push('lease')
    if (req.url.endsWith('/resources')) return reply([])
    if (req.url.endsWith('/control')) {
      control.push(JSON.parse(bytes))
      return reply({accepted:true})
    }
    if (req.url.endsWith('/suggestions')) {
      if (JSON.stringify(JSON.parse(bytes))!==JSON.stringify({sites:packet.suggestions})) violations.push('suggestions')
      return reply({})
    }
    if (req.url.endsWith('/progress')) {
      const {state}=JSON.parse(bytes)
      states.push(state)
      return reply({state:cancelling?'cancelling':state})
    }
    if (req.url.endsWith('/begin')) return reply({id:'upload',blockSize:65536,next:0})
    if (req.url.endsWith('/part')) uploaded.push(bytes)
    if (req.url.endsWith('/finish')) states.push('finished')
    reply({})
  })
  const origin='http://127.0.0.1:'+await bind(api)
  const service=orchestrator({origin,token,workspace,tls,admit:async key=>{
    if (key!=='browser') throw Error('denied')
  }})
  t.after(async()=>{await service.close();api.close()})
  const metric='http://127.0.0.1:'+await bind(service.metrics)+'/backlog'
  const options={address:'127.0.0.1',port:await bind(service.relay),ca:tls.cert,token:'browser'}
  assert.deepEqual(await (await fetch(metric)).json(),{backlog:0})
  backlog=1
  assert.deepEqual(await (await fetch(metric)).json(),{backlog:1})
  backlog=2
  assert.equal((await fetch(metric)).status,503)
  assert.equal((await fetch(metric+'/claim')).status,404)
  await assert.rejects(take({...options,ca:(await certificate(t)).cert},assert.fail))
  await assert.rejects(take({...options,token:'other'},assert.fail),/admission/)
  assert.equal(claims,0)
  assert.equal(await take(options,assert.fail),false)
  assert.equal(claims,1)
  queued=true
  job.controller=(await endpoint()).publicKey
  const movie=randomBytes(300000)
  const recording=await take(options,async stream=>{
    const chunk=await readRequest(stream)
    const request=JSON.parse(chunk)
    for (const secret of [workspace,token,job.lease,job.id]) assert.ok(!chunk.includes(secret))
    assert.deepEqual(request.live,live)
    assert.equal(await take(options,assert.fail),false)
    assert.equal(claims,2)
    backlog=1
    assert.deepEqual(await (await fetch(metric)).json(),{backlog:0})
    const proxy=await liveProxy(live.origins,stream.iterator({destroyOnReturn:false}),stream)
    assert.equal(request.controller,job.controller)
    assert.deepEqual(await proxy.exchange({done:true}),{accepted:true})
    assert.deepEqual(await proxy.exchange(packet),{})
    assert.deepEqual(control,[{done:true}])
    proxy.status(0)
    await until(()=>states.includes('recording'))
    await proxy.close()
    const header=Buffer.from(JSON.stringify({kind:'run',status:'complete',scenario:{sha256:revision.id},
      settings:{profile:false},live:{policy:live.id},output:{bytes:movie.length,
        sha256:createHash('sha256').update(movie).digest('hex')}}))
    const size=Buffer.alloc(4)
    size.writeUInt32BE(header.length)
    await pipeline([size,header,movie],stream)
  })
  assert.ok(recording)
  await until(()=>states.includes('finished'))
  assert.deepEqual(Buffer.concat(uploaded),movie)
  delete job.controller
  for (const cancel of [false,true]) {
    await until(async()=>(await (await fetch(metric)).json()).backlog===1)
    queued=true
    await take(options,async stream=>{
      await readRequest(stream)
      if (cancel) {
        cancelling=true
        await new Promise(resolve=>stream.once('close',resolve))
      } else stream.destroy()
    })
    await until(()=>states.includes(cancel?'cancelled':'failed'))
  }
  assert.equal(claims,4)
  assert.equal(states.filter(x=>x==='finished').length,1)
  assert.deepEqual(violations,[])
})

// Opt-in smoke test. Docker has no network. Its only pipe forwards opaque
// TLS bytes to the local relay. The author uses a separate disposable tab.
const training=process.argv.includes('--training')
const store=training || process.argv.includes('--store')
const azure=process.argv.includes('--azure-store')
if (azure && (!process.argv.includes('--browser') || !store || training))
  throw Error('Use --browser --store --azure-store for the isolated Azure field test.')

function storePod() {
  const kube=['--context','aks-sparx-prod-cus','-n','itsademo-recording']
  const {items}=JSON.parse(execFileSync('kubectl',[...kube,'get','pods','-l','job-name=store-check','-o','json'],{windowsHide:true}))
  assert.equal(items.length,1)
  const [{spec,metadata,status}]=items
  assert.match(metadata.name,/^store-check-[a-z0-9]+$/)
  assert.ok(!metadata.deletionTimestamp && status.phase==='Running' && status.containerStatuses[0].ready)
  assert.equal(spec.runtimeClassName,'kata-vm-isolation')
  assert.equal(spec.nodeSelector['kubernetes.azure.com/agentpool'],'recspot')
  assert.equal(spec.automountServiceAccountToken,false)
  assert.deepEqual(spec.volumes.map(v=>v.name),['scratch'])
  assert.equal(spec.containers.length,1)
  assert.match(spec.containers[0].image,/^ghcr\.io\/wizeworksllc\/itsademo-record@sha256:[a-f0-9]{64}$/)
  // Kata exec sessions can start without the entrypoint's NoNewPrivs bit.
  // Set it before Node starts and still verify Chromium's additional sandbox.
  return [...kube,'exec','-i',metadata.name,'-c','browser','--','setpriv','--no-new-privs','node']
}

if (process.argv.includes('--browser')) test('sandboxed Chromium through the TLS relay'+(store?' with private sign-in':''),{timeout:165000},async t=>{
  const tls=await certificate(t),token=randomBytes(32).toString('hex'),workspace=randomUUID()
  const example=store?'./examples/live-store.json':'./examples/live-uuid.json'
  const revision=customRevision(readEditable(JSON.parse(await readFile(new URL(example,import.meta.url)))))
  if (azure) assert.ok(storeFixture({draft:revision.draft,revision:revision.id,controller:true,
    live:livePolicy([],revision,true)}))
  const job={protocol:2,kind:'record',id:randomUUID(),workspace,target:'managed',device:null,project:'studio',
    revision:revision.id,draft:revision.draft,live:livePolicy([],revision,true).id,storage:null,profile:false,lease:randomUUID()}
  const blocks=[]
  let state='queued',report,control,approved=false,authorize
  if (store) {
    assert.equal(job.draft.url,'https://www.saucedemo.com/inventory.html')
    const { chromium }=await import('playwright')
    const browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
    control=controlRelay({controlRunner:()=>{},controlAuthor:()=>state})
    t.after(async()=>{control.close();await browser.close()})
    const {phone,controller}=await previewFixture(browser,{id:job.id,revision:job.revision,
      site:new URL(job.draft.url).origin,relay:control,timeout:35000,
      clean:data=>assert.ok(!data.includes('"value"'),'Unsealed input in preview request')})
    job.controller=controller
    authorize=async()=>{
      await phone.waitForSelector('#private-screen:visible')
      assert.equal(state,'preparing')
      const verify=await storeLogin(browser,phone,training)
      await phone.tap('#private-check')
      await phone.tap('#private-resume')
      await phone.waitForSelector('#private-panel',{state:'hidden'})
      assert.ok(approved)
      assert.equal(await phone.evaluate(()=>document.querySelector('#private-screen').width),0)
      await phone.close()
      return verify
    }
  }
  const api=createServer(async(req,res)=>{
    const body=Buffer.concat(await Array.fromAsync(req))
    const reply=value=>res.end(JSON.stringify(value))
    if (req.headers.authorization!=='Bearer '+token) return res.writeHead(403).end()
    if (req.url==='/v1/runner/trial/claim') {
      if (req.headers['x-recording-workspace']!==workspace) return res.writeHead(403).end()
      return reply(job)
    }
    if (req.headers['x-job-lease']!==job.lease) return res.writeHead(403).end()
    if (control && req.url.endsWith('/control')) {
      const packet=JSON.parse(body)
      if (packet.done) approved=true
      try {return reply(await control.publish(null,job.id,job.lease,packet))}
      catch {return res.writeHead(409).end()}
    }
    if (req.url.endsWith('/resources')) return reply([])
    if (req.url.endsWith('/progress')) {
      state=JSON.parse(body).state
      if (store && state==='recording' && !approved) return res.writeHead(409).end()
      return reply({state})
    }
    if (req.url.endsWith('/begin')) return reply({id:'movie',blockSize:512*1024,next:0})
    if (req.url.endsWith('/part')) blocks[Number(req.headers['x-block-index'])]=body
    if (req.url.endsWith('/finish')) report=JSON.parse(body).report
    reply({})
  })
  const origin='http://127.0.0.1:'+await bind(api)
  const service=orchestrator({origin,token,workspace,tls,admit:async key=>assert.equal(key,'fixture')})
  t.after(async()=>{await service.close();api.close()})
  const port=await bind(service.relay)
  const remote=azure?storePod():null
  const args=remote??['run','--rm','--init','--interactive','--network=none','--read-only',
    ...(training?['--env','ITSADEMO_PUBLIC_STORE_TRIAL=1']:[]),
    '--security-opt=no-new-privileges','--security-opt=seccomp='+await sandboxPath(),'--cap-drop=ALL',
    '--tmpfs','/tmp:rw,noexec,nosuid,nodev,size=2g,mode=1777','--user=1000:1000','--cpus=2','--memory=3g',
    '--pids-limit=256','--log-driver=none','--entrypoint','node','itsademo-record:aks-check']
  const child=spawn(remote?'kubectl':'docker',[...args,'--input-type=module','-e',`
      import { createServer } from 'node:net'
      import { once } from 'node:events'
      import { take } from '/app/platform/aks-browser.mjs'
      import { verifySandbox } from '/app/platform/aks-sandbox.mjs'
      import { createRequire } from 'node:module'
      import { mkdtemp } from 'node:fs/promises'
      import { recordStream } from '/app/platform/record.mjs'
      console.log=()=>{}
      process.chdir(await mkdtemp('/tmp/store-check-'))
      setTimeout(()=>process.exit(1),145000).unref()
      await verifySandbox(createRequire('/app/package.json')('playwright').chromium)
      const bridge=createServer(socket=>{
        process.stdin.pipe(socket).pipe(process.stdout)
        bridge.close()
      }).listen(0,'127.0.0.1')
      await once(bridge,'listening')
      await take({address:'127.0.0.1',port:bridge.address().port,token:'fixture',
        ca:Buffer.from('${tls.cert.toString('base64')}','base64')},stream=>recordStream(()=>{},stream))
    `],{windowsHide:true,timeout:155000})
  const socket=connect(port,'127.0.0.1')
  socket.on('error',()=>socket.destroy())
  child.stdin.on('error',()=>socket.destroy())
  child.stderr.resume()
  child.stdout.pipe(socket).pipe(child.stdin)
  t.after(()=>socket.destroy())
  const [[code],verify]=await Promise.all([once(child,'close'),authorize?.()])
  assert.equal(code,0,'Browser stopped during '+state)
  await until(()=>report || state==='failed')
  assert.ok(report,'No completed upload')
  const bytes=Buffer.concat(blocks)
  assert.equal(createHash('sha256').update(bytes).digest('hex'),report.output.sha256)
  assert.equal(report.live.policy,job.live)
  assert.equal(!!report.live.privateStart,store)
  let compared
  if (store) {
    assert.equal(report.scenario.sha256,job.revision)
    assert.ok(report.steps.every(s=>s.status==='done'))
    assert.deepEqual(report.steps.filter(s=>s.step===1).map(s=>s.scene),job.draft.scenes.map(s=>s.name))
    compared=verify(bytes,JSON.stringify({report,job}))
  }
  const dir=await mkdtemp(join(tmpdir(),'itsademo-aks-video-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const movie=join(dir,'movie.mp4')
  await writeFile(movie,bytes)
  const details=JSON.parse(execFileSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries',
    'stream=width,height,duration,nb_frames','-of','json',movie],{windowsHide:true})).streams[0]
  assert.ok(Number(details.duration)>0 && Number(details.nb_frames)>0)
  if (store) assert.equal(compared,Number(details.nb_frames))
  if (remote) {
    const local=fileURLToPath(new URL('./.local/',import.meta.url))
    await mkdir(local,{recursive:true})
    const output=await mkdtemp(join(local,'azure-store-'))
    await writeFile(join(output,'walkthrough.mp4'),bytes)
    t.diagnostic(JSON.stringify({output,sha256:report.output.sha256,steps:report.steps.length,blocked:report.live.blockedResources}))
    execFileSync('kubectl',[...remote,'-e',"require('node:fs').writeFileSync('/tmp/verified','ok',{flag:'wx'})"],{windowsHide:true,timeout:12000})
  }
  t.diagnostic(JSON.stringify(details))
})
