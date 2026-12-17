// Operator-selected AKS acceptance test only. No project or browser input
// can enable it. liveFiles has already recomputed and verified the revision.
const origin='https://www.saucedemo.com'
const inventory=origin+'/inventory.html'
const revision='2da486814d4bba25ca0a78971fec52ab94d9dd9a8dc89823b7fb19594b5ead50'

export function storeFixture(request) {
  return !!request.controller && request.revision===revision &&
    request.draft.url===inventory && request.live.origins.length===1 &&
    request.live.origins[0]===origin && !request.live.signin && !request.kit
}

// Read only the public training account from the empty demo page. Leave
// first-screen verification and consent to the normal private handoff.
export async function openTrainingCatalog(page) {
  try {
    await page.goto(origin+'/',{waitUntil:'domcontentloaded',timeout:15000})
    const form=page.locator('#login_button_container')
    await form.waitFor({state:'visible',timeout:5000})
    if (page.url()!==origin+'/') throw Error()
    const sample=async selector=>(await page.locator(selector).innerText({timeout:3000})).split('\n')[1]?.trim()
    const user=await sample('#login_credentials'),password=await sample('.login_password')
    if (user!=='standard_user' || !/^[a-z_]{5,50}$/.test(password??'') || page.url()!==origin+'/') throw Error()
    const name=form.locator('input#user-name'),secret=form.locator('input#password[type=password]')
    if (await name.inputValue() || await secret.inputValue()) throw Error()
    await name.fill(user,{timeout:3000})
    await secret.fill(password,{timeout:3000})
    await form.locator('#login-button').click({timeout:3000})
    await page.waitForURL(inventory,{timeout:10000})
    await page.locator('.inventory_list').waitFor({state:'visible',timeout:5000})
    if (page.url()!==inventory) throw Error()
  } catch {
    // Playwright diagnostics can include form values.
    throw Error('Public training store did not reach the catalog.')
  }
}
