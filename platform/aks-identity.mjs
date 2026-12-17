import { readFile } from 'node:fs/promises'
import { request } from 'node:https'

const namespace='itsademo-recording',audience='itsademo-recording-relay'
const credentials='/var/run/secrets/kubernetes.io/serviceaccount/'
const denied=()=>{throw Error('Pod admission failed.')}

// Only the orchestrator has these narrowly scoped Kubernetes permissions.
// Read its rotating API token for each call. Never include response bodies
// or HTTP error details in logs (TokenReview echoes the submitted token).
async function cluster(path,body,signal) {
  const [ca,key]=await Promise.all([readFile(credentials+'ca.crt'),readFile(credentials+'token','utf8')])
  return new Promise((resolve,reject)=>{
    const req=request({hostname:'kubernetes.default.svc',path,ca,signal,
      method:body?'POST':'GET',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'}},
    async res=>{
      try {
        if (res.statusCode!==200 && !(body && res.statusCode===201)) denied()
        let size=0
        const chunks=[]
        for await (const chunk of res) {
          if ((size+=chunk.length)>512*1024) denied()
          chunks.push(chunk)
        }
        resolve(JSON.parse(Buffer.concat(chunks).toString()))
      } catch (error) {res.destroy();reject(error)}
    })
    req.on('error',reject)
    req.end(body?JSON.stringify(body):undefined)
  })
}

export function podAdmission(image,api=cluster) {
  if (!/^ghcr\.io\/wizeworksllc\/itsademo-record@sha256:[a-f0-9]{64}$/.test(image)) denied()
  return async (token,address,signal)=>{
    const {status}=await api('/apis/authentication.k8s.io/v1/tokenreviews',{
      apiVersion:'authentication.k8s.io/v1',kind:'TokenReview',spec:{token,audiences:[audience]}},signal)
    const user=status?.user
    if (status?.authenticated!==true || status.error || status.audiences?.length!==1 ||
        status.audiences[0]!==audience || user?.username!=='system:serviceaccount:'+namespace+':browser') denied()
    const name=user.extra?.['authentication.kubernetes.io/pod-name']?.[0]
    const uid=user.extra?.['authentication.kubernetes.io/pod-uid']?.[0]
    if (!/^browser-[a-z0-9-]{1,55}$/.test(name) || !/^[a-f0-9-]{36}$/.test(uid)) denied()
    const pod=await api('/api/v1/namespaces/'+namespace+'/pods/'+name,null,signal)
    const {metadata,spec}=pod
    if (metadata.uid!==uid || metadata.deletionTimestamp || pod.status.phase!=='Running' ||
        pod.status.podIP!==address || spec.hostNetwork || spec.serviceAccountName!=='browser' ||
        spec.runtimeClassName!=='kata-vm-isolation' || spec.nodeSelector?.['kubernetes.azure.com/agentpool']!=='recspot' ||
        spec.nodeSelector['kubernetes.azure.com/scalesetpriority']!=='spot' || spec.automountServiceAccountToken!==false ||
        spec.containers.length!==1 || spec.containers[0].image!==image || spec.restartPolicy!=='Never' ||
        !metadata.ownerReferences?.some(o=>o.kind==='Job' && o.controller===true)) denied()

    // Atomic create, not an in-memory nonce. A reconnect, rotated token, or
    // replacement broker cannot claim twice. The marker dies with the pod.
    await api('/apis/coordination.k8s.io/v1/namespaces/'+namespace+'/leases',{
      apiVersion:'coordination.k8s.io/v1',kind:'Lease',metadata:{name:'used-'+uid,namespace,
        ownerReferences:[{apiVersion:'v1',kind:'Pod',name,uid}]},spec:{holderIdentity:uid}},signal)
  }
}
