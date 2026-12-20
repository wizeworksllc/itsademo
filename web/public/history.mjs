import { effects, toScenario } from './model.mjs'
import { typeOfTake } from './cut-plan.mjs'
import { icon } from './ui.mjs'
import { setupSharing } from './share.mjs'
import { loadFeedbackCounts } from './feedback.mjs'

const $ = id=>document.getElementById(id)
const date = value=>new Date(value).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})
const title = (version,index)=>'Version '+(index+1)+(version.label ? ' · '+version.label : '')
const text = (tag,value,css)=>{
  const el = document.createElement(tag)
  el.textContent = value
  if (css) el.className = css
  return el
}
function action(label,click,css) {
  const button = text('button',label,css)
  button.onclick = click
  return button
}

// Align unchanged rows so an insertion doesn't look like edits to every
// later step. Pair unmatched runs between anchors as replacements.
function align(left,right,key) {
  const a = left.map(key), b = right.map(key)
  const grid = Array.from({length:a.length+1},()=>new Uint16Array(b.length+1))
  for (let i=a.length-1;i>=0;i--)
    for (let j=b.length-1;j>=0;j--)
      grid[i][j] = a[i] === b[j] ? 1+grid[i+1][j+1] : Math.max(grid[i+1][j],grid[i][j+1])
  const pairs = []
  let i=0,j=0,x=0,y=0
  function gap() {
    while (x<i || y<j) pairs.push([x<i ? x++ : null,y<j ? y++ : null])
  }
  while (i<a.length && j<b.length) {
    if (a[i] === b[j]) {
      gap()
      pairs.push([i++,j++])
      x=i; y=j
    } else if (grid[i+1][j] >= grid[i][j+1]) i++
    else j++
  }
  i=a.length; j=b.length
  gap()
  return pairs
}

function stepLabel(step) {
  if (!step) return null
  if (step.action === 'pause') return 'Pause · '+step.duration+' ms'
  if (step.action === 'wide') return 'Wide'
  const input = ['type','select'].includes(step.action) ? ' · '+JSON.stringify(step.input) : ''
  return step.action+' · '+step.by+' '+JSON.stringify(step.value)+input
}

export function differences(before,after) {
  const rows = []
  const add = (field,from,to)=>{ if (from !== to) rows.push({field,from,to}) }
  add('Project name',before.name,after.name)
  add('Starting URL',before.url,after.url)
  const brand = d=>d.brand ? d.brand.name+' · '+d.brand.id.slice(0,10) : 'Default style'
  add('Brand',brand(before),brand(after))
  const names = {embedded:'Embedded frame',zoom:'Camera zoom',voice:'Voice',captions:'Captions',highlights:'Highlights'}
  for (const effect of effects) add(names[effect],before[effect]?'On':'Off',after[effect]?'On':'Off')
  for (const [i,j] of align(before.scenes,after.scenes,s=>s.name)) {
    const a = i == null ? null : before.scenes[i]
    const b = j == null ? null : after.scenes[j]
    const scene = 'Scene '+((j ?? i)+1)
    add(scene,a?.name,b?.name)
    add(scene+' · Text',a?.line || '',b?.line || '')
    const left = a?.steps || [], right = b?.steps || []
    for (const [m,n] of align(left,right,stepLabel))
      add(scene+' · Step '+((n ?? m)+1),stepLabel(m==null ? null : left[m]),stepLabel(n==null ? null : right[n]))
  }
  return rows
}

export function listTakes(meta) {
  return meta.versions.flatMap((version,index)=>version.runs.filter(run=>run.take)
    .map(run=>({version,run,index}))).sort((a,b)=>b.run.at-a.run.at)
}

export function setupHistory({entry,project,save,refresh,restore,recorder,restoreAssembly}) {
  const modal = $('history')
  const sharing = setupSharing({entry,save,takes:listTakes})
  const approved = ()=>{
    const meta = entry()
    if (!meta.approval) return
    return listTakes(meta).find(({run})=>run.take === meta.approval.take && run.video === meta.approval.sha256)
  }
  function open(item) {
    modal.close()
    recorder.showTake(item.version,item.run.take)
  }
  $('approved-take').onclick = $('open-approved').onclick = ()=>{const item=approved(); if (item) open(item)}
  $('clear-approval').onclick = async ()=>{
    const meta = entry()
    if (!confirm('Clear this project’s approval? '+(meta.links?.approved?'The approved link and embed will be revoked. ':'')+'All recordings will stay in History.')) return
    if (meta.links?.approved) {
      modal.inert = true
      try { await sharing.revoke(meta,'approved') }
      catch (err) { return show('Could not confirm link revocation. '+err.message) }
      finally { modal.inert = false }
    }
    const prior = meta.approval
    delete meta.approval
    if (!save()) {
      meta.approval = prior
      return show('Could not save. Reload Workspace before changing approval.')
    }
    refresh()
    show('Approval cleared. The recording is still available.')
  }
  function compare(index) {
    const versions = entry().versions
    const choices = [...versions.map((v,i)=>({label:title(v,i),draft:v.draft})),{label:'Current draft',draft:project()}]
    const left = $('compare-from'), right = $('compare-to')
    for (const select of [left,right]) select.replaceChildren(...choices.map((v,i)=>new Option(v.label,String(i))))
    const unchanged = JSON.stringify(project()) === JSON.stringify(versions.at(-1).draft)
    left.selectedIndex = Math.max(0,versions.length-(unchanged?2:1))
    right.selectedIndex = versions.length-(unchanged && versions.length>1 ? 1 : 0)
    const render = ()=>{
      const rows = differences(choices[left.selectedIndex].draft,choices[right.selectedIndex].draft)
      $('change-count').textContent = rows.length ? rows.length+(rows.length===1?' change':' changes') : 'No changes to scenes, steps, text or settings.'
      $('changes').replaceChildren(...rows.map(({field,from,to})=>{
        const row = document.createElement('div')
        row.append(text('b',field),text('span',from || '—'),text('span',to || '—'))
        return row
      }))
    }
    if(Number.isInteger(index)){left.selectedIndex=index;right.selectedIndex=versions.length}
    $('reverse-compare').onclick=()=>{
      const prior=left.selectedIndex
      left.selectedIndex=right.selectedIndex
      right.selectedIndex=prior
      render()
    }
    left.onchange = right.onchange = render
    render()
    $('comparison').showModal()
  }
  $('compare').onclick = compare

  function rename(version,i,row) {
    if (row.querySelector('form')) return
    const form = document.createElement('form')
    const input = document.createElement('input')
    input.maxLength = 60
    input.placeholder = 'Version name'
    input.setAttribute('aria-label','Name version '+(i+1))
    input.value = version.label || ''
    const cancel = action('Cancel',()=>form.remove())
    cancel.type='button'
    form.append(input,text('button','Save name'),cancel)
    form.onsubmit = e=>{
      e.preventDefault()
      const prior = version.label
      version.label = input.value.trim()
      if (!save()) {
        version.label = prior
        return show('Unable to save the name. Reload Workspace and try again.')
      }
      show()
    }
    row.append(form)
    input.select()
  }

  function show(message='') {
    const {versions,approval} = entry()
    const counters = new Map()
    const current = approved()
    $('approval').hidden = !current
    if (current) $('approval-name').textContent = title(current.version,current.index)+
      ' · '+typeOfTake(current.run)+' · '+date(approval.at)
    $('compare').disabled = !versions.length
    $('history-project').textContent = project().name || 'Untitled demo'
    $('info').textContent = message
    $('records').replaceChildren(...versions.map((version,i)=>{
      const row = document.createElement('div')
      const head = document.createElement('div')
      head.className = 'version-head'
      const caption = document.createElement('div')
      const count = version.draft.scenes.length
      caption.append(text('b',title(version,i)),text('small',date(version.at)+' · '+count+(count===1?' scene':' scenes')))
      const copy = action('Open as copy',()=>{modal.close(); restore(structuredClone(version.draft))})
      const edit = action(version.label?'Rename':'Name version',()=>rename(version,i,row))
      const rerun = action(version.runs.length?'Rerun':'Record',()=>{
        try {
          toScenario(version.draft)
          modal.close()
          recorder.rerun(version,title(version,i))
        } catch (error) { show(error.message+' Open a copy to edit this version.') }
      },'rerun')
      rerun.insertAdjacentHTML('afterbegin',icon('repeat')+' ')
      rerun.disabled = recorder.running()
      caption.lastElementChild.append(' · '+version.runs.length+(version.runs.length===1?' take':' takes'))
      head.append(caption,action('Compare with draft',()=>compare(i)),copy,edit,rerun)
      row.append(head)
      for (const run of [...version.runs].reverse()) {
        const line = document.createElement('p')
        const prefix = run.assembled || run.masked || run.manual || run.imported ? typeOfTake(run)+' · ' : run.profile?'Saved profile · ':''
        const details = (run.cutName?run.cutName+' · ':'')+date(run.at)+(run.seconds?' · '+run.seconds+'s':'')+(run.video?' · Video hash matched':'')
        const badge = text('span',prefix+run.status,'run-result')
        badge.dataset.status = run.status
        line.append(badge,text('span',details))
        if (run.take) {
          if (run.status==='complete') {
            const counter = text('span','','history-feedback')
            counter.hidden = true
            counters.set(run.take,counter)
            line.append(counter)
          }
          if (current?.run===run) line.append(text('strong','Approved'))
          else if (run.approvedAt) line.append(text('span','Previously approved'))
          if (run.assembled && run.clips) line.append(action('Edit assembly',()=>{
            try { restoreAssembly(run.clips,run.mix,run.captions) }
            catch (error) { show(error.message) }
          },'edit-assembly'))
          line.append(action('Open take',()=>open({version,run})))
        }
        row.append(line)
      }
      return row
    }).reverse())
    const choice=$('version-choice')
    const multiple=versions.some(v=>v.runs.length>1)
    $('version-filter').hidden=versions.length<2&&!multiple
    choice.replaceChildren(new Option('All versions and takes',''),...(multiple?[new Option('Latest take per version','latest')]:[]),
      ...versions.map((v,i)=>new Option(title(v,i),String(i))).reverse())
    choice.onchange=()=>{
      for(const [index,row] of [...$('records').children].entries()){
        row.hidden=!['','latest'].includes(choice.value)&&versions.length-1-index!==Number(choice.value)
        row.querySelectorAll('p').forEach((take,i)=>{take.hidden=choice.value==='latest'&&i>0})
      }
    }
    loadFeedbackCounts(counters)
    if (!versions.length) $('records').textContent = 'Save your first version to compare changes or rerun it later.'
    if (!modal.open) modal.showModal()
  }

  function offerApproval(version,take,report) {
    const meta = entry()
    const run = version.runs.find(r=>r.take===take && r.at===Date.parse(report.finishedAt))
    if (!run || run.status!=='complete' || !meta.versions.includes(version)) return
    const current = approved()
    const chosen = current?.run === run
    const previous = current && title(current.version,current.index)+
      ' · '+typeOfTake(current.run)+' · '+date(current.run.at)
    const label = title(version,meta.versions.indexOf(version))+' · '+typeOfTake(run)
    $('share-reviewed').onclick = ()=>sharing.open({take,sha256:report.output.sha256})
    $('approval-choice').hidden = false
    $('approval-hint').textContent = chosen ? label+' is the approved take for this project.' :
      current ? 'Current approval · '+previous+'. The previous video stays in History.' :
      'Check the content and private details before approving '+label+'. Approval stays on this computer.'
    const button = $('approve')
    button.disabled = chosen
    button.textContent = chosen ? 'Approved' : current ? 'Replace approval' : 'Approve take'
    button.onclick = async ()=>{
      if (chosen || entry() !== meta) return
      const linked = !!meta.links?.approved
      const warning = run.maskPlan ? 'This original will show private details covered by your masks. ' : ''
      if (current ? !confirm('Replace the approval for '+previous+' with '+label+'? '+warning+
          (linked?'This updates the viewer and embed. Share any new transcript separately. ':'')+'Both videos will remain in History.') :
          warning && !confirm(warning+'Approve the original?')) return
      const at = Date.now()
      const prior = {approval:meta.approval,video:run.video,approvedAt:run.approvedAt}
      const next = {take,at,sha256:report.output.sha256}
      let restoreLink
      if (linked) {
        $('approval-choice').inert = true
        $('approval-hint').textContent = 'Checking the replacement video…'
        try { restoreLink = await sharing.replace(meta,next) }
        catch (error) {
          $('approval-hint').textContent = error.message+' Check the link in Share before continuing.'
          return
        } finally { $('approval-choice').inert = false }
      }
      run.video = report.output.sha256
      run.approvedAt = at
      meta.approval = next
      if (!save()) {
        meta.approval = prior.approval
        run.video = prior.video
        run.approvedAt = prior.approvedAt
        let warning = 'Approval could not be saved. Reload Workspace before trying again.'
        if (restoreLink) {
          $('approval-choice').inert = true
          try { await restoreLink(); warning += ' Check Share to restore any shared transcript.' }
          catch { warning += ' Check Share because the link may have changed.' }
          finally { $('approval-choice').inert = false }
        }
        $('approval-hint').textContent = warning
        return
      }
      refresh()
      offerApproval(version,take,report)
    }
  }
  async function revokeAll(meta) {
    for (const kind of ['approved','review']) await sharing.revoke(meta,kind)
  }
  return {show,offerApproval,approved,revokeAll}
}
