import assert from 'node:assert/strict'

export const submit=page=>page.click('#prompt button.primary')
export const action=(page,key)=>page.locator('[data-act="'+key+'"]').first().click()
export async function sidebar(page){
 await page.waitForSelector('#bar h1')
 if(!await page.isVisible('#side'))await page.click('#bar .mobile')
 await page.waitForSelector('#side:visible')
}
export async function nav(page,section){
 await sidebar(page)
 // Reopening the current section also refreshes the catalog before redrawing it.
 const previous=await page.waitForSelector('#bar h1')
 await page.click('nav [data-act="nav:'+section+'"]')
 await page.waitForFunction(el=>!el.isConnected,previous)
 await previous.dispose()
 await page.waitForSelector('#bar h1:has-text("'+(section==='Devices'?'Recording devices':section)+'")')
}
export async function choose(page,id){
 await nav(page,'Scenarios')
 await action(page,'select:'+id)
 await page.waitForSelector('#detail [data-act="edit:'+id+'"]')
}
export async function edit(page,id){
 await choose(page,id)
 await page.locator('#detail [data-act="edit:'+id+'"]').first().click()
 await page.waitForSelector('[data-ed=setup]')
}
export async function destination(page,id,target='cloud'){
 await choose(page,id)
 await action(page,'run:'+id)
 await page.check('#prompt [name=destination][value="'+target+'"]')
 await submit(page)
 await page.waitForSelector(target==='cloud'?'#prompt [name=visibility]':'#prompt [name=device]')
}
export async function confirmRun(page,mode='fresh'){
 if(await page.isVisible('#prompt [name=start]'))await page.selectOption('#prompt [name=start]',mode)
 else assert.equal(mode,'fresh')
 const approval=page.locator('#prompt input[type=checkbox][required]')
 if(await approval.count())await approval.check()
 await submit(page)
 await page.waitForSelector(mode==='fresh'?'#bar h1:has-text("Production queue")':'#private-panel[open]')
}
export async function state(home,expected,timeout=80000){
 const until=Date.now()+timeout
 let last
 do{
  last=(await home()).jobs[0]
  if(last?.state===expected)return last
  if(last&&['failed','declined','interrupted','completed','cancelled','saved'].includes(last.state))break
  await new Promise(resolve=>setTimeout(resolve,400))
 }while(Date.now()<until)
 assert.equal(last?.state,expected,'Latest job '+last?.id+' was '+last?.state+', expected '+expected)
}
export async function cancelJob(page,id){
 await action(page,'cancel:'+id)
 await submit(page)
 await page.waitForSelector('[data-act="cancel:'+id+'"]',{state:'detached'})
}
export async function play(page,id){
 await nav(page,'Recordings')
 await page.locator('.films button[data-act="play:'+id+'"]').last().click()
 await page.waitForFunction(()=>document.querySelector('#review-video')?.readyState>=2)
}
export async function closePlayer(page){
 await page.click('#project-review [aria-label="Close review"]')
 await page.waitForSelector('#project-review',{state:'detached'})
 await page.waitForURL(url=>!url.hash)
}
export async function assemble(page,id){
 await nav(page,'Recordings')
 await action(page,'assemble')
 await page.selectOption('#prompt [name=id]',id)
 await submit(page)
 await page.waitForSelector('#assembly[open]')
}
export async function newSpace(page,name){
 await nav(page,'Settings')
 await action(page,'newSpace')
 await page.fill('#prompt [name=name]',name)
 await Promise.all([page.waitForEvent('load'),submit(page)])
 await page.waitForFunction(v=>document.querySelector('#space')?.selectedOptions[0]?.textContent===v,name)
}
export async function switchSpace(page,option){
 await sidebar(page)
 await Promise.all([page.waitForEvent('load'),page.selectOption('#space',option)])
 await page.waitForSelector('.resume')
}
