import { setTimeout as sleep } from 'node:timers/promises';
import { readFile } from 'node:fs/promises';
import { locate } from './locator.js';

class CheckpointError extends Error {}

const checkpointMs = 10 * 60 * 1000;
const returnDecisionMs = 2 * 60 * 1000;
const returnMessage = 'ItsaDemo stopped the provider return before the app could finish connecting. Recording discarded.';

// A provider can immediately return to the app without showing permissions.
// The first response in a popup can redirect before Playwright emits "popup".
// Arm the dedicated recording browser before clicking. Keep the guard active
// through shutdown, including while the user decides what to do with the take.
export async function guardCallback(tab, callback, handoff) {
  const context = tab.context();
  const cdp = await context.browser().newBrowserCDPSession();
  context.once('close', () => cdp.detach().catch(() => {}));
  cdp.on('Fetch.requestPaused', async ({ requestId }) => {
    handoff.stopped = true;
    try {
      await cdp.send('Fetch.fulfillRequest', {
        requestId, responseCode: 204, responseHeaders: [{ name: 'Cache-Control', value: 'no-store' }],
      });
    } catch {
      await cdp.send('Fetch.failRequest', { requestId, errorReason: 'Aborted' }).catch(() => {});
    }
  });
  await cdp.send('Fetch.enable', { patterns: [
    { urlPattern: callback, resourceType: 'Document' },
    { urlPattern: callback + '\\?*', resourceType: 'Document' },
  ] });
  // A context route can fulfill a direct navigation before Chrome's network
  // interception runs. Handle that case ahead of other application routes.
  await context.route(url => url.origin + url.pathname === callback, route => {
    if (!route.request().isNavigationRequest()) return route.fallback();
    handoff.stopped = true;
    return route.fulfill({ status: 204, headers: { 'cache-control': 'no-store' } });
  });
}

async function explainReturn(control, matchMs = null) {
  console.log('  Provider return stopped by ItsaDemo. Capture remains off.');
  if (control && !control.isClosed() && control.url() === 'about:blank') {
    const timing = matchMs === null
      ? 'ItsaDemo didn’t detect a permissions screen before the provider tried to return.'
      : matchMs === 0
        ? 'The permissions check only matched briefly.'
        : 'The longest permissions match lasted about ' + (matchMs / 1000).toFixed(1) + ' seconds.';
    const end = Date.now() + returnDecisionMs;
    // Read the click and replace the controls in one browser task. A return
    // may have arrived while the operator's request was still pending.
    const observation = await control.evaluate(({ end, timing }) => {
      const { decision, requested } = document.body.dataset;
      const outcome = decision === 'resume'
        ? 'Record permissions was clicked, but the provider returned before recording could start.'
        : requested
          ? 'Record permissions was clicked earlier, but the screen did not pass the checks.'
          : 'No recording request was received.';
      const observation = outcome + ' ' + timing;
      document.title = 'ItsaDemo! · Return stopped';
      document.querySelector('#phase').textContent = 'Capture off';
      document.querySelector('#intro').hidden = true;
      document.querySelector('#private').hidden = true;
      document.querySelector('#stopped').hidden = false;
      document.querySelector('#observation').textContent = observation;
      document.querySelector('#status').textContent = '';
      document.querySelector('#details').hidden = true;
      document.body.dataset.until = String(end);
      document.querySelector('#start').hidden = document.querySelector('#resume').hidden = true;
      if (document.body.dataset.decision !== 'discard') delete document.body.dataset.decision;
      document.querySelector('#save').hidden = document.querySelector('#save').disabled = false;
      document.querySelector('#discard').disabled = false;
      document.querySelector('#discard').textContent = 'Close and discard';
      return observation;
    }, { end, timing });
    console.log('  ' + observation);
    await control.bringToFront();
    while (!control.isClosed() && control.url() === 'about:blank' && Date.now() < end) {
      const decision = await readDecision(control);
      if (decision === 'discard') break;
      if (decision === 'save') return 'app-only';
      await sleep(200);
    }
  }
  throw new CheckpointError(returnMessage);
}

function checkTabs(control, provider, deadline) {
  if (Date.now() >= deadline) throw new CheckpointError('Checkpoint timed out after 10 minutes. Recording discarded.');
  if (control.isClosed()) throw new CheckpointError('ItsaDemo controls closed. Recording discarded.');
  if (provider.isClosed()) throw new CheckpointError('Provider tab closed. Recording discarded.');
  if (control.url() !== 'about:blank') throw new CheckpointError('Controls navigated away. Recording discarded.');
}

async function readDecision(tab) {
  try {
    return await tab.evaluate(() => document.body.dataset.decision);
  } catch (err) {
    if (tab.isClosed() || /has been closed/.test(err.message)) {
      throw new CheckpointError('ItsaDemo controls closed. Recording discarded.');
    }
    throw new CheckpointError('ItsaDemo controls unavailable. Recording discarded.');
  }
}

export async function prepareCheckpoint(page, step) {
  const tab = await page.context().newPage();
  await tab.setContent(await readFile(new URL('./checkpoint.html', import.meta.url), 'utf8'));
  const deadline = Date.now() + checkpointMs;
  await tab.evaluate(({ duration, origin, deadline, capture }) => {
    document.querySelector('#site').textContent = new URL(origin).hostname;
    document.querySelector('#seconds').textContent = String(duration / 1000);
    if (capture === 'still') document.querySelector('#details').textContent =
      'ItsaDemo will capture one checked frame and hold it for ' + duration / 1000 + ' seconds in the video. The window will close automatically.';
    document.body.dataset.until = String(deadline);
    const tick = () => {
      const left = Math.max(0, Math.ceil((Number(document.body.dataset.until) - Date.now()) / 1000));
      document.querySelector('#clock').textContent = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
    };
    tick();
    setInterval(tick, 500);
    document.addEventListener('click', event => {
      if (!event.isTrusted || !event.target.matches('button')) return;
      document.body.dataset.decision = event.target.id;
      document.querySelectorAll('button').forEach(button => { button.disabled = true; });
      if (event.target.id === 'resume') {
        document.body.dataset.requested = 'yes';
        document.querySelector('#phase').textContent = 'Checking screen…';
        window.notifyRecordRequest();
      }
    });
  }, { duration: step.duration, origin: step.origin, deadline, capture: step.capture });
  await tab.bringToFront();
  const visible = await tab.evaluate(() => document.visibilityState === 'visible' && !!document.querySelector('#start')?.offsetWidth);
  if (!visible) throw new CheckpointError('ItsaDemo controls are hidden. Sign-in was not started.');
  await tab.evaluate(() => { document.querySelector('#start').disabled = false; });
  console.log('  Waiting for Start sign-in on the ItsaDemo! · Paused tab. No recording yet.');
  while (true) {
    checkTabs(tab, page, deadline);
    const decision = await readDecision(tab);
    if (decision === 'discard') throw new CheckpointError('Cancelled before starting sign-in.');
    if (decision === 'start') break;
    await sleep(200);
  }
  await tab.evaluate(() => {
    delete document.body.dataset.decision;
    document.querySelector('#phase').textContent = 'Opening provider…';
  });
  await page.bringToFront();
  return tab;
}

const privateFields = [
  'input:not([type=hidden],[type=submit],[type=button],[type=reset],[type=radio],[type=checkbox],[type=image])',
  'textarea', '[contenteditable=true]', '[autocomplete=one-time-code]',
  'img[alt*="QR code" i]', '[aria-label*="QR code" i]',
].map(selector => selector + ':visible').join(',');

async function consentClip(provider, popup, step, state) {
  const control = state.control;
  const deadline = Date.now() + checkpointMs;
  checkTabs(control, provider, deadline);
  // Interrupt the polling delay on a click. This notification never authorizes
  // recording. The trusted button decision and live screen still have to pass.
  let wake = new AbortController();
  await control.exposeFunction('notifyRecordRequest', () => wake.abort());
  let follow = await control.evaluate(deadline => {
    document.body.dataset.until = String(deadline);
    document.querySelector('#phase').textContent = 'Recording paused';
    document.querySelector('#intro').hidden = document.querySelector('#start').hidden = true;
    document.querySelector('#details').hidden = document.querySelector('#private').hidden = false;
    document.querySelector('#resume').hidden = false;
    const follow = document.querySelector('#follow').checked;
    if (follow) document.querySelector('#return-tip').textContent = 'This tab will come forward once if the permissions screen is detected. You can also return here manually.'
    document.querySelectorAll('button').forEach(button => { button.disabled = false; });
    return follow;
  }, deadline);
  await provider.bringToFront();
  const marker = locate(provider, step.readyWhen).filter({ visible: true }).first();
  const ready = async () => {
    if (state.handoff.stopped) return false;
    if (provider.isClosed() || new URL(provider.url()).origin !== step.origin) return false;
    for (const frame of provider.frames()) {
      if (await frame.locator(privateFields).count()) return false;
    }
    return await marker.isVisible() && !state.handoff.stopped;
  };
  console.log('  Capture paused (' + (popup ? 'popup' : 'same tab') + '). Sign in privately, then use the ItsaDemo! · Paused tab.');
  // Measure consecutive observations without storing any provider content.
  let matchStart = null, longestMatch = null;
  while (true) {
    if (state.handoff.stopped) return explainReturn(control, longestMatch);
    checkTabs(control, provider, deadline);
    const decision = await readDecision(control);
    if (decision === 'discard') throw new CheckpointError('Recording discarded at the private checkpoint.');
    if (decision !== 'resume') {
      const matched = await ready().catch(() => false);
      const changed = matched !== (matchStart !== null);
      if (matched) {
        const now = performance.now();
        matchStart ??= now;
        if (longestMatch === null) console.log('  Possible permissions screen detected. Capture remains paused.');
        longestMatch = Math.max(longestMatch ?? 0, now - matchStart);
      } else matchStart = null;
      if (changed) {
        // Changing the title signals a possible match even without automatic return.
        await control.evaluate(matched => {
          document.title = matched ? 'ItsaDemo! · Review permissions' : 'ItsaDemo! · Paused';
          document.querySelector('#instruction').textContent = matched
            ? 'Review the permissions screen' : 'Sign in privately';
          if (matched) document.querySelector('#status').textContent = '';
        }, matched);
      }
      if (follow && matched && performance.now() - matchStart >= 1000) {
        follow = false;
        await control.evaluate(() => {
          document.querySelector('#return-tip').textContent = 'Check the provider tab before recording. Sign-in is still private.';
        });
        await control.bringToFront().catch(() => {});
      }
      await sleep(200, undefined, { signal: wake.signal }).catch(err => {
        if (err.name !== 'AbortError') throw err;
      });
      if (wake.signal.aborted) wake = new AbortController();
      continue;
    }
    console.log('  Record permissions clicked. Checking the current screen.');
    if (await ready().catch(() => false)) break;
    if (state.handoff.stopped) return explainReturn(control, longestMatch);
    matchStart = null;
    await control.evaluate(() => {
      delete document.body.dataset.decision;
      document.title = 'ItsaDemo! · Paused';
      document.querySelector('#instruction').textContent = 'Sign in privately';
      document.querySelector('#phase').textContent = 'Recording paused';
      document.querySelector('#status').textContent =
        'Still paused. Check the provider, the permissions text and any visible sign-in fields. Try again or discard.';
      document.querySelectorAll('button').forEach(button => { button.disabled = false; });
    });
    console.log('  Still paused. Permission screen check did not pass.');
  }

  const approvedUrl = provider.url();
  let changed = false;
  const navigation = frame => { if (frame === provider.mainFrame()) changed = true; };
  provider.on('framenavigated', navigation);
  const guard = async () => {
    if (!await ready() || changed || provider.url() !== approvedUrl) {
      throw new CheckpointError('Permission screen changed. Recording discarded.');
    }
  };
  try {
    await provider.bringToFront();
    if (step.capture !== 'still') await control.close();
    console.log('  Recording the confirmed permission screen.');
    // The normal page and native feeds stay detached. Only release frames
    // after both checks pass. No login screen, address bar or control tab.
    let update;
    const end = performance.now() + step.duration;
    do {
      await guard();
      const jpeg = await provider.screenshot({ type: 'jpeg', quality: 95, timeout: 3000 });
      await guard();
      const safe = step.maskRegion ? await redact(jpeg, state.viewport, step.maskRegion) : jpeg;
      if (step.capture === 'still') {
        await guard();
        checkTabs(control, provider, deadline);
        await provider.close();
        await control.close();
        await state.video.still(safe, popup);
        await sleep(step.duration);
        await state.video.pause();
        return;
      }
      if (!update) update = await state.video.still(safe, popup);
      else await update(safe);
      state.video.check();
      await sleep(45);
    } while (performance.now() < end);
    await guard();
  } catch (err) {
    if (step.capture === 'still' && state.handoff.stopped && !control.isClosed()) {
      return await explainReturn(control, longestMatch);
    }
    throw err;
  } finally {
    provider.off('framenavigated', navigation);
  }
}

async function redact(jpeg, viewport, rect) {
  const { createCanvas, loadImage } = await import('@napi-rs/canvas');
  const image = await loadImage(jpeg);
  if (image.width !== viewport.width || image.height !== viewport.height) {
    throw new Error('Unexpected dimensions for privacy mask');
  }
  const canvas = createCanvas(image.width, image.height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0);
  ctx.fillStyle = '#171c26';
  ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
  if (rect.width >= 250 && rect.height >= 50) {
    ctx.fillStyle = 'white';
    ctx.font = '22px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Sign-in codes hidden', rect.x + rect.width / 2, rect.y + rect.height / 2);
  }
  return canvas.toBuffer('image/jpeg', 95);
}

// Both paths end the scenario. Actions on the provider are always manual.
export async function previewSignIn(page, target, step, state) {
  const { video, timeline, handoff, timeout } = state;
  await timeline.settle();
  await video.pause();
  const popups = new Set();
  const opened = child => popups.add(child);
  page.on('popup', opened);
  const matches = candidate => !candidate.isClosed() && new URL(candidate.url()).origin === step.origin;
  const callback = step.callbackPath && new URL(step.callbackPath, page.url()).href;
  try {
    if (callback) await guardCallback(page, callback, handoff);
    handoff.origin = step.origin;
    const end = Date.now() + timeout;
    if (step.action === 'privateSignIn') checkTabs(state.control, page, end);
    await target.click({ noWaitAfter: true });
    let provider;
    while (!provider && Date.now() < end) {
      if (handoff.stopped) return await explainReturn(state.control);
      provider = [...popups, page].find(matches);
      if (!provider) await sleep(80);
    }
    if (!provider) throw new Error('The specified provider did not open');
    if (handoff.stopped) return await explainReturn(state.control);
    await provider.waitForLoadState('domcontentloaded', { timeout });
    if (handoff.stopped) return await explainReturn(state.control);
    if (step.action === 'privateSignIn') {
      return await consentClip(provider, provider !== page, step, state);
    }
    await provider.locator('body').waitFor({ state: 'visible', timeout });
    await sleep(1200);
    if (handoff.stopped) throw new CheckpointError(returnMessage);
    if (!matches(provider)) throw new Error('Provider changed during preview');
    const url = provider.url();
    const jpeg = await provider.screenshot({
      type: 'jpeg', quality: 95, timeout,
      style: 'input:not([type=submit]):not([type=button]), textarea, [contenteditable=true] { -webkit-text-fill-color: transparent !important; caret-color: transparent !important } input::placeholder { -webkit-text-fill-color: #717680 !important }',
      mask: [provider.locator('input:not([type=hidden]):not(:placeholder-shown):is([type=password],[type=email],[type=tel],[type=text]):visible')],
      maskColor: '#e5e7eb',
    });
    if (handoff.stopped || provider.url() !== url || !matches(provider)) throw new Error('Provider changed during preview');
    const popup = provider !== page;
    console.log('  Provider preview · ' + step.origin + (popup ? ' · popup' : ' · same tab'));
    const frame = step.maskRegion ? await redact(jpeg, state.viewport, step.maskRegion) : jpeg;
    await video.still(frame, popup);
    await sleep(step.duration);
  } catch (err) {
    // Never echo a provider redirect URL or OAuth query parameters.
    if (err instanceof CheckpointError) throw err;
    if (step.action === 'privateSignIn') throw new Error('Private checkpoint interrupted. Recording discarded.');
    throw new Error('Could not preview ' + step.origin + ' (' + err.name + '). Check the origin and sign-in screen.');
  } finally {
    page.off('popup', opened);
    delete handoff.origin;
    delete handoff.stopped;
  }
}
