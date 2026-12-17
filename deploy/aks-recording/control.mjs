// Production GitHub Actions only. All sensitive inputs to kubectl use stdin.
import { execFileSync } from 'node:child_process'
import { randomBytes,createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { isIPv4 } from 'node:net'
import { fileURLToPath } from 'node:url'
import { resolve4 } from 'node:dns/promises'
import { setTimeout as wait } from 'node:timers/promises'
import { parseAllDocuments } from 'yaml'

const ns='itsademo-recording',cluster='aks-sparx-prod-cus'
const read=name=>readFileSync(new URL(name,import.meta.url),'utf8')
const check=(ok,message)=>{if (!ok) throw Error(message)}
const sha256=value=>createHash('sha256').update(value).digest('hex')

export function render({platform,record,ip,kedaLabels,training=false}) {
  check([platform,record].every(d=>/^[a-f0-9]{64}$/.test(d)),'Invalid image digest.')
  check(isIPv4(ip) && ip.startsWith('10.0.'),'Unexpected service IP.')
  const yaml=read('trial.yaml').replaceAll('__PLATFORM_DIGEST__',platform)
    .replaceAll('__BROWSER_DIGEST__',record).replaceAll('__RELAY_IP__',ip)
  const docs=parseAllDocuments(yaml).map(doc=>doc.toJS())
  const get=(kind,name)=>docs.find(d=>d.kind===kind && d.metadata.name===name)
  const scaled=get('ScaledJob','browser'),relay=get('Deployment','relay')
  if (training===true) scaled.spec.jobTargetRef.template.spec.containers[0].env.push(
    {name:'ITSADEMO_PUBLIC_STORE_TRIAL',value:'1'})
  check(scaled.metadata.annotations['autoscaling.keda.sh/paused']==='true' &&
    scaled.spec.maxReplicaCount===1 && relay.spec.replicas===0,'Trial must start paused.')
  check(Object.values(kedaLabels).some(v=>v==='keda-operator'),'Unexpected KEDA operator selector.')
  get('NetworkPolicy','relay').spec.ingress[1].from[0].podSelector.matchLabels=kedaLabels
  return {docs,relay,scaled,get}
}

export function probes({relay,scaled},{ip,api,studio,external}) {
  check([ip,api,studio,external].every(isIPv4),'Expected IPv4 test destinations.')
  const jobs=[]
  for (const [name,template] of [['relay-check',relay.spec.template],['sandbox-check',scaled.spec.jobTargetRef.template]]) {
    const pod=structuredClone(template),spec=pod.spec,container=spec.containers[0]
    spec.automountServiceAccountToken=false
    delete spec.serviceAccountName
    spec.volumes=spec.volumes.filter(v=>v.name==='scratch')
    container.volumeMounts=container.volumeMounts.filter(v=>v.name==='scratch')
    container.workingDir='/app'
    container.env=[]
    spec.restartPolicy='Never'
    if (name==='relay-check') {
      container.command=['node','--input-type=module','-e',`
        import {createServer} from 'node:net'
        for (const port of [8080,8443]) createServer(socket=>socket.end()).listen(port,'0.0.0.0')
      `]
      container.readinessProbe={tcpSocket:{port:8443},periodSeconds:2}
    } else {
      container.command=['node','--input-type=module','-e',read('probe.mjs')]
      container.env=[{name:'RELAY',value:ip},{name:'API',value:api},{name:'STUDIO',value:studio},
        {name:'PUBLIC',value:external},{name:'NODE',valueFrom:{fieldRef:{fieldPath:'status.hostIP'}}}]
    }
    jobs.push({apiVersion:'batch/v1',kind:'Job',metadata:{name,namespace:ns},
      spec:{template:pod,backoffLimit:0,activeDeadlineSeconds:1200,ttlSecondsAfterFinished:300}})
  }
  return jobs
}

// Reuse only the credential-free sandbox probe. The test operator streams
// TLS over kubectl exec. No Studio deployment or scaler is enabled.
export function storeCheck(probe) {
  const job=structuredClone(probe)
  const spec=job.spec.template.spec,container=spec.containers[0]
  check(job.metadata.name==='sandbox-check' && spec.automountServiceAccountToken===false &&
    !spec.serviceAccountName && spec.volumes.every(v=>v.name==='scratch') &&
    spec.runtimeClassName==='kata-vm-isolation','Expected an isolated sandbox probe.')
  job.metadata.name='store-check'
  job.spec.activeDeadlineSeconds=420
  container.workingDir='/tmp'
  container.env=[]
  container.command=['node','--input-type=module','-e',`
    import {existsSync} from 'node:fs'
    setTimeout(()=>process.exit(1),360000)
    setInterval(()=>{if(existsSync('/tmp/verified')) process.exit(0)},1000)
  `]
  return job
}

function run(command,args,input) {
  return execFileSync(command,args,{input,encoding:'utf8',stdio:['pipe','pipe','pipe'],timeout:95000,maxBuffer:4194304}).trim()
}
const kube=(...args)=>run('kubectl',['--context',cluster,...args])
const get=(kind,name,namespace=ns)=>JSON.parse(kube('get',kind,name,'-n',namespace,'-o','json','--ignore-not-found')||'null')
function apply(doc,dry=false) {
  const args=['--context',cluster,'apply','--server-side','--field-manager=itsademo-trial','-f','-']
  if (dry) args.push('--dry-run=server')
  try {run('kubectl',args,JSON.stringify(doc))}
  catch(error) {
    if (doc.kind==='Secret') throw Error('Could not apply trial Secret '+doc.metadata.name)
    throw Error('Could not apply '+doc.kind+'/'+doc.metadata.name+' '+error.stderr?.slice(0,350))
  }
}
const remove=(kind,name)=>kube('delete',kind,name,'-n',ns,'--ignore-not-found','--timeout=60s')
function digest(image,sha) {
  const result=run('docker',['buildx','imagetools','inspect','ghcr.io/wizeworksllc/itsademo-'+image+':sha-'+sha])
  return result.match(/^Digest:\s+sha256:([a-f0-9]{64})$/m)?.[1]
}
async function verify(set,ip,store) {
  const [external]=await resolve4('studio.itsademo.app')
  const [listener,probe]=probes(set,{ip,api:get('svc','kubernetes','default').spec.clusterIP,
    studio:get('svc','app','itsademo').spec.clusterIP,external})
  const checks=[listener,probe]
  if (store) checks.push(storeCheck(probe))
  try {
    for (const job of checks) {
      const name=job.metadata.name
      remove('job',name)
      apply(job,true)
      apply(job)
      console.log('Started '+name)
      for (let attempt=0;;attempt++) {
        const current=get('job',name)
        if (current?.status?.failed || attempt>=145) {
          console.log(kube('get','pods','-n',ns,'-o','wide'))
          console.log(kube('get','events','-n',ns,'--field-selector','type=Warning','--sort-by=.lastTimestamp').slice(-2000))
          if (current?.status?.failed) console.log(kube('logs','job/'+name,'-n',ns,'--tail=20'))
          throw Error(name+' failed or timed out.')
        }
        if (job===listener && get('endpoints','relay')?.subsets?.some(s=>s.addresses?.length)) break
        if (job!==listener && current?.status?.succeeded) {
          console.log(kube('logs','job/'+name,'-n',ns,'--tail=5'))
          break
        }
        await wait(6000)
      }
    }
  } finally {
    for (const job of checks.reverse()) remove('job',job.metadata.name)
  }
}


function patch(kind,name,changes) {
  kube('patch',kind,name,'-n',ns,'--type=merge','-p',JSON.stringify(changes))
}
export const busyBrowser=pods=>pods.some(p=>!['Failed','Succeeded'].includes(p.status?.phase))

function stop(drain=false) {
  // Recheck here as a take can start while the workflow waits for a runner.
  if (drain) check(!busyBrowser(JSON.parse(kube('get','pods','-n',ns,'-l','app=browser','-o','json')).items),
    'A browser is still active. Let it finish or cancel it in Studio, then run stop again.')
  const job=get('scaledjob','browser')
  if (job) patch('scaledjob','browser',{metadata:{annotations:{'autoscaling.keda.sh/paused':'true'}}})
  const deployed=get('deploy','relay')
  if (deployed?.spec.replicas) patch('deploy','relay',{spec:{replicas:0}})
  if (get('deploy','app','itsademo').spec.template.spec.containers[0].env.some(e=>e.name==='ITSADEMO_RECORD_TRIAL')) {
    kube('set','env','deployment/app','-n','itsademo','ITSADEMO_RECORD_TRIAL-')
    kube('rollout','status','deployment/app','-n','itsademo','--timeout=80s')
  }
  for (const name of ['trial','relay-tls']) remove('secret',name)
  remove('configmap','relay-ca')
  console.log('Trial stopped and temporary credentials removed.')
}

function secret(name,values,type='Opaque') {
  const data=Object.fromEntries(Object.entries(values).map(([key,value])=>[key,Buffer.from(value).toString('base64')]))
  apply({apiVersion:'v1',kind:'Secret',metadata:{name,namespace:ns},type,data})
}

function start(set,workspace) {
  const pair=run('openssl',['req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:P-256',
    '-nodes','-days','1','-subj','/CN=relay.itsademo-recording.svc','-addext',
    'subjectAltName=DNS:relay.itsademo-recording.svc','-keyout','-','-out','-'])
  const cert=pair.match(/-----BEGIN CERTIFICATE-----[^-]+-----END CERTIFICATE-----/s)?.[0]
  const key=pair.match(/-----BEGIN PRIVATE KEY-----[^-]+-----END PRIVATE KEY-----/s)?.[0]
  check(cert && key,'Failed to create short-lived TLS material.')
  const token=randomBytes(32).toString('hex'),expires=Date.now()+45*60000
  try {
    secret('trial',{workspace,token})
    secret('relay-tls',{'tls.crt':cert,'tls.key':key},'kubernetes.io/tls')
    apply({apiVersion:'v1',kind:'ConfigMap',metadata:{namespace:ns,name:'relay-ca'},data:{'ca.crt':cert}})
    kube('set','env','deployment/app','-n','itsademo','ITSADEMO_RECORD_TRIAL='+[workspace,expires,sha256(token)].join(':'))
    kube('rollout','status','deployment/app','-n','itsademo','--timeout=80s')
    patch('deployment','relay',{spec:{replicas:1}})
    kube('rollout','status','deployment/relay','-n',ns,'--timeout=80s')
    patch('scaledjob','browser',{metadata:{annotations:{'autoscaling.keda.sh/paused':null}}})
    kube('wait','scaledjob/browser','-n',ns,'--for=condition=Ready','--timeout=80s')
    console.log('Trial expires at '+new Date(expires).toISOString()+'. Run stop after the test.')
  } catch (error) {stop();throw error}
}

export function checkCluster(aks) {
  check(aks.provisioningState==='Succeeded' && aks.networkProfile.networkPolicy==='cilium' &&
    aks.networkProfile.networkDataplane==='cilium' && aks.workloadAutoScalerProfile?.keda?.enabled===true,
  'Wait for Cilium and KEDA to finish provisioning.')
  const pool=aks.agentPoolProfiles.find(p=>p.name==='recspot')
  check(pool?.provisioningState==='Succeeded' && pool.scaleSetPriority==='Spot' &&
    pool.spotMaxPrice>0 && pool.spotMaxPrice<=0.06 && pool.minCount===0 && pool.maxCount===1 &&
    pool.enableAutoScaling===true && pool.workloadRuntime==='KataVmIsolation' &&
    pool.osSku==='AzureLinux' && pool.vmSize==='Standard_D4ads_v7','Unexpected Spot pool configuration.')
}

async function main({OPERATION:op,GITHUB_SHA:sha,WORKSPACE:workspace,FULL_POOL:pool}) {
  check(['verify','verify-store','start','start-store','stop'].includes(op),'Choose an operation.')
  if (op==='stop') return stop(true)
  check(pool!=='true' && /^[0-9a-f]{40}$/.test(sha),'Expected a scoped trial release.')
  const activate=op==='start' || op==='start-store'
  if (activate) check(/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(workspace),'Enter a workspace UUID.')
  const app=get('deployment','app','itsademo').spec.template.spec.containers[0]
  check(app.image==='ghcr.io/wizeworksllc/itsademo-platform:sha-'+sha,'Wait for the matching Studio release.')
  check(!app.env.some(e=>e.name==='ITSADEMO_RECORD_TRIAL'),'Stop the previous trial first.')
  checkCluster(JSON.parse(run('az',['aks','show','-g','rg-sparx-prod-cus','-n',cluster,'-o','json'])))
  const operator=get('deployment','keda-operator','kube-system')
  check(operator?.status?.readyReplicas>0,'KEDA operator unavailable.')
  const kedaLabels=operator.spec.selector.matchLabels
  const platform=digest('platform',sha),record=digest('record',sha)
  const initial=render({platform,record,ip:'10.0.0.1',kedaLabels})
  const service=initial.get('Service','relay')
  delete service.spec.clusterIP
  apply(initial.get('Namespace',ns))
  check(!get('deployment','relay')?.spec.replicas,'Stop the running relay first.')
  for (const doc of initial.docs.filter(item=>item.kind==='NetworkPolicy')) apply(doc)
  apply(service)
  const ip=get('svc','relay').spec.clusterIP
  const set=render({platform,record,ip,kedaLabels,training:op==='start-store'})
  const pull=get('secret','ghcr-pull','itsademo')
  check(pull?.type==='kubernetes.io/dockerconfigjson','Missing registry credentials.')
  apply({apiVersion:'v1',kind:'Secret',metadata:{namespace:ns,name:'ghcr-pull'},type:pull.type,
    data:{'.dockerconfigjson':pull.data['.dockerconfigjson']}})
  const resources=set.docs.filter(d=>!['Namespace','NetworkPolicy','Service'].includes(d.kind))
  for (const doc of resources) apply(doc,true)
  await verify(set,ip,op==='verify-store')
  if (activate) {
    for (const doc of resources) apply(doc)
    start(set,workspace)
  }
}
if (process.argv[1]===fileURLToPath(import.meta.url)) main(process.env).catch(error=>{
  // Child-process errors can contain complete manifests and command arguments.
  console.error(error.cmd?'Command failed. '+String(error.stderr??'').slice(0,300):error.message)
  process.exitCode=1
})
