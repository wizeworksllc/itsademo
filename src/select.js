import { setTimeout as sleep } from 'node:timers/promises';
import { glide } from './cursor.js';

// The operating system's dropdown is outside both page and window capture.
// Have Chromium paint the real select picker inside the page for this step.
function preparePicker(select) {
  if (!(select instanceof HTMLSelectElement) || select.multiple || select.size > 1 ||
      !CSS.supports('appearance', 'base-select') || !CSS.supports('selector(::picker(select))')) return null;

  const root = select.getRootNode();
  const style = getComputedStyle(select);
  let sheet;
  if (style.appearance !== 'base-select') {
    const id = 'data-itsademo-' + crypto.getRandomValues(new Uint32Array(1))[0];
    const selector = 'select[' + id + ']';
    const bounds = select.getBoundingClientRect();
    const row = Math.max(30, Math.min(44, parseFloat(style.fontSize) * 2.4));
    sheet = new CSSStyleSheet();
    sheet.replaceSync(`
      ${selector}, ${selector}::picker(select) { appearance:base-select !important; }
      ${selector} {
        box-sizing:border-box !important; width:${bounds.width}px !important;
        height:${bounds.height}px !important; align-items:center; gap:2px;
        font:${style.font}; color:${style.color};
      }
      ${selector}::picker-icon { ${style.backgroundImage !== 'none' ? 'display:none' : ''} }
      ${selector}::picker(select) {
        font:inherit; color:CanvasText; background:Canvas; padding:4px; margin-block:4px;
        min-width:anchor-size(width); max-height:min(45vh, 360px);
        border:1px solid color-mix(in srgb, CanvasText 18%, Canvas);
        border-radius:8px; box-shadow:0 5px 18px #0002;
      }
      ${selector} option {
        padding:4px 12px 4px 8px; min-height:${row}px; box-sizing:border-box;
        border-radius:4px; gap:7px; align-items:center; font:inherit;
      }
      ${selector} option:enabled:hover {
        background:#205cc8; color:white;
      }
    `);
    root.adoptedStyleSheets.push(sheet);
    select.setAttribute(id, '');
    return () => {
      select.removeAttribute(id);
      root.adoptedStyleSheets = root.adoptedStyleSheets.filter(s => s !== sheet);
    };
  }
  return () => {};
}

export async function chooseOption(page, target, step, position) {
  const occurrence = step.occurrence ?? 1;
  const direct = async () => {
    if (step.occurrence === undefined && step.value === undefined) return target.selectOption({ label: step.label });
    const index = await target.evaluate((el, {label, occurrence, value}) => (value === undefined
      ? Array.from(el.options).filter(o => o.label === label)[occurrence - 1]
      : Array.from(el.options).find(o => o.label === label && o.value === value))?.index, {label:step.label, occurrence, value:step.value});
    if (index === undefined) throw new Error(step.value === undefined ? 'Requested option occurrence is missing'
      : 'No option has this label and value');
    return target.selectOption({ label: step.label, index });
  };
  if (step.showMenu === false) return direct();
  const select = await target.elementHandle();
  const cleanup = await select.evaluateHandle(preparePicker);
  let option;
  try {
    if (await cleanup.evaluate(fn => !fn)) {
      console.log('  No in-page picker available. Selecting directly.');
      return await direct();
    }
    await select.click();
    if (!await select.evaluate(el => el.matches(':open'))) {
      throw new Error('Dropdown did not open. Use showMenu: false for direct selection.');
    }
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('itsademo:picker', { detail: true })));
    option = await page.waitForFunction(({ select, label, occurrence, value }) => {
      if (!select.isConnected || !select.matches(':open')) throw new Error('Dropdown closed before selection');
      const match = (value === undefined ? Array.from(select.options).filter(o => o.label === label)[occurrence - 1] : Array.from(select.options).find(o => o.label === label && o.value === value));
      if (!match) {
        if (value !== undefined && Array.from(select.options).some(o => o.value === value)) {
          throw new Error('The option with this value has a different label');
        }
        return false;
      }
      if (match.matches(':disabled') || !match.getClientRects().length) {
        throw new Error('The requested option is disabled or hidden');
      }
      return match;
    }, { select, label: step.label, occurrence, value: step.value });
    await sleep(390);
    // Aim past the label so the pointer leaves the words readable.
    const offset = await glide(page, option.asElement(), position, .85);
    await sleep(330);
    await option.asElement().click({ position: offset });
    // Controlled fields may briefly restore the old value while a route or
    // query updates. Wait for the result without ever clicking a second time.
    await page.waitForFunction(({ select, label, occurrence, value }) =>
      !select.isConnected || (!select.matches(':open') && select.selectedOptions[0]?.label === label &&
        select.selectedOptions[0] === (value === undefined ? Array.from(select.options).filter(o => o.label === label)[occurrence - 1] : Array.from(select.options).find(o => o.label === label && o.value === value))),
    { select, label: step.label, occurrence, value: step.value }).catch(err => {
      if (err.name === 'TimeoutError') throw new Error('The dropdown did not commit the requested option');
      throw err;
    });
  } finally {
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('itsademo:picker'))).catch(() => {});
    await cleanup.evaluate(fn => fn?.()).catch(() => {});
    await option?.dispose();
    await cleanup.dispose();
    await select.dispose();
  }
}
