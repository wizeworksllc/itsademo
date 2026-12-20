import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, rm, access, readFile, writeFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { createInterface } from 'node:readline/promises';
import { recorder } from './recorder.js';
import { watermarkOverlay } from './watermark.js';
import { glide, highlight, installCursor } from './cursor.js';
import { prepareNarration, render, timeline } from './narration.js';
import { profilePath } from './profile.js';
import { restrictDocuments } from './recording-site.js';
import { compileCapture, fitWindow } from './window.js';
import { camera } from './camera.js';
import { chooseOption } from './select.js';
import { prepareCheckpoint, previewSignIn } from './signin.js';
import { locate } from './locator.js';
import { describeOutput, evidencePath, reviewSummary, scrub, stepLog, version, writeEvidence } from './evidence.js';
import { gatherSecrets, hide } from './secrets.js';

// A partial take is useful for editing, but must never satisfy a script
// expecting the requested permissions recording.
export class PartialRecording extends Error {
  constructor(file, duration) {
    super('No permissions clip. Saved app footage only (' + duration.toFixed(1) + 's)\n  ' + file);
    this.file = file;
    this.duration = duration;
  }
}

async function saveAppFootage(movie, output) {
  const base = output.replace(/\.mp4$/i, '') + '-app-only';
  for (let n = 1; ; n++) {
    const file = base + (n === 1 ? '' : '-' + n) + '.mp4';
    try {
      await copyFile(movie, file, constants.COPYFILE_EXCL);
      return file;
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
    }
  }
}

async function launch(browser, headed) {
  const choices = browser ? [browser] : ['chrome', 'msedge', 'chromium'];
  const errors = [];
  for (const channel of choices) {
    try {
      return await chromium.launch({
        channel: channel === 'chromium' ? undefined : channel, headless: !headed, chromiumSandbox: true,
      });
    } catch (err) {
      errors.push(channel + ': ' + err.message.split('\n')[0]);
    }
  }
  throw new Error(errors.join('\n') + '\nInstall Chrome, Edge or run npx playwright install chromium.');
}

async function perform(step, state) {
  const { video, pages, position } = state;
  const page = pages.at(-1);
  if (step.action === 'return') {
    if (!page.isClosed()) await page.waitForEvent('close');
    pages.pop();
    await video.follow(pages.at(-1), pages.length > 1);
    return;
  }
  if (page.isClosed()) throw new Error('The active tab closed. Use return after a popup closes.');
  switch (step.action) {
    case 'focus': return state.camera.move(page, locate(page, step.target), step);
    case 'wide': return state.camera.move(page, null, step);
    case 'navigate': {
      const response = !state.started && state.preparedStart
        ? await state.preparedStart(page, step.url)
        : await page.goto(step.url, { waitUntil: 'load' });
      if (response && response.status() >= 400) throw new Error('Navigation returned HTTP ' + response.status());
      if (!state.started) {
        if (step.startLink) {
          const href = await locate(page, step.startLink).getAttribute('href');
          if (!href) throw new Error('startLink must resolve to a link');
          const destination = new URL(href, page.url());
          if (destination.origin !== new URL(step.url).origin) throw new Error('startLink must stay on the same site');
          const result = await page.goto(destination.href, { waitUntil: 'load' });
          if (result && result.status() >= 400) throw new Error('Start link returned HTTP ' + result.status());
        }
        if (step.startWhen) {
          console.log('  Capture off. Waiting for ' + JSON.stringify(step.startWhen));
          await locate(page, step.startWhen).waitFor({state: 'visible', timeout: step.startTimeout ?? state.timeout});
          console.log('  Recording started.');
        }
        await video.follow(page);
        state.started = true;
      }
      return;
    }
    case 'manual': {
      await state.timeline.settle();
      await video.pause();
      const terminal = createInterface({ input: process.stdin, output: process.stdout });
      try {
        await terminal.question('  Capture paused. ' + step.message + ' Press Enter to resume. ');
      } finally {
        terminal.close();
      }
      if (!page.isClosed()) await video.follow(page, pages.length > 1);
      return;
    }
    case 'pause': return sleep(step.duration);
    case 'narrate':
    case 'caption': return state.timeline.cue(step);
    case 'press': return page.keyboard.press(step.key);
    case 'reload': {
      const response = await page.reload({ waitUntil: 'load' });
      if (response && response.status() >= 400) throw new Error('Reload returned HTTP ' + response.status());
      return;
    }
  }
  const target = locate(page, step.target);
  if (step.action === 'upload') {
    if (!await target.evaluate(el => el.matches('input[type=file]'))) throw new Error('Upload needs a file input');
    return target.setInputFiles(step.file);
  }
  if (step.action === 'highlight') return highlight(target, step, state.color);
  if (step.action === 'scroll') {
    await target.waitFor({ state: 'visible' });
    await target.evaluate(element => element.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    await page.waitForFunction(element => {
      const { top, bottom } = element.getBoundingClientRect();
      return top < innerHeight && bottom > 0;
    }, await target.elementHandle());
    await target.scrollIntoViewIfNeeded();
    return;
  }
  if (['assert', 'waitFor'].includes(step.action)) return waitForTarget(page, target, step, state.timeout);
  await glide(page, target, position);
  await sleep(125);
  if (step.action === 'previewSignIn' || step.action === 'privateSignIn') {
    return previewSignIn(page, target, step, state);
  }
  if (step.action === 'hover') return target.hover();
  if (step.action === 'select') return chooseOption(page, target, step, position);
  if (step.popup) {
    await video.pause();
    const [child] = await Promise.all([page.waitForEvent('popup'), target.click()]);
    pages.push(child);
    await child.waitForLoadState('domcontentloaded');
    await video.follow(child, true);
    return;
  }
  await target.click();
  await enter(target, step, state);
  await sleep(270);
}

// Type or fill text. A secret only goes into a password box, so the
// browser shows dots and the value never appears on camera.
async function enter(target, step, state) {
  if (step.action !== 'type' && step.action !== 'fill') return;
  let text = step.text;
  if (step.secret) {
    if (!await target.evaluate(el => el instanceof HTMLInputElement && el.type === 'password')) {
      throw new Error('The secret ' + step.secret + ' can only go into a password box. Nothing was typed.');
    }
    text = state.secrets.get(step.secret);
  }
  if (step.action === 'fill') return target.fill(text);
  await target.fill('');
  await target.pressSequentially(text, { delay: step.delay ?? 72 });
}

// A step by an actor: a second browser, off camera, such as a test
// customer who sends the message the recording then answers.
async function performActor(step, state) {
  const actor = state.actors.get(step.actor);
  const page = actor.page;
  switch (step.action) {
    case 'navigate': {
      const response = await page.goto(step.url, { waitUntil: 'load' });
      if (response && response.status() >= 400) throw new Error('Navigation returned HTTP ' + response.status());
      return;
    }
    case 'pause': return sleep(step.duration);
    case 'press': return page.keyboard.press(step.key);
    case 'reload': {
      const response = await page.reload({ waitUntil: 'load' });
      if (response && response.status() >= 400) throw new Error('Reload returned HTTP ' + response.status());
      return;
    }
  }
  const target = locate(page, step.target);
  if (['assert', 'waitFor'].includes(step.action)) return waitForTarget(page, target, step, state.timeout);
  if (step.action === 'upload') return target.setInputFiles(step.file);
  if (step.action === 'select') {
    if (step.value) return target.selectOption({ value: step.value });
    return target.selectOption({ label: step.label });
  }
  await target.click();
  await enter(target, step, state);
}

// Open each actor's browser. An actor with a profile uses its own signed-in
// Chrome profile for that site (itsademo login <site> --as <name>).
async function openActors(spec, options) {
  const actors = new Map();
  let browser;
  try {
    for (const actor of spec.actors ?? []) {
      const headless = !(actor.visible || options.headed);
      let context;
      if (actor.profile) {
        context = await chromium.launchPersistentContext(profilePath(actor.profile, actor.name), {
          channel: 'chrome', executablePath: process.env.ITSADEMO_CHROME, headless, chromiumSandbox: true,
          viewport: { width: 1280, height: 800 },
        });
      } else {
        browser ??= await launch(options.browser, !headless);
        context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      }
      context.setDefaultTimeout(spec.timeout);
      actors.set(actor.name, { context, page: context.pages()[0] ?? await context.newPage() });
    }
  } catch (err) {
    await closeActors({ actors, browser });
    throw err;
  }
  return { actors, browser };
}

async function closeActors(cast) {
  for (const { context } of cast?.actors.values() ?? []) await context.close().catch(() => {});
  await cast?.browser?.close().catch(() => {});
}

// Wait for a target. With reload, reload the page each time a try runs
// out, so work done in the background appears without a manual step.
export async function waitForTarget(page, target, step, fallback) {
  const wanted = { state: step.state ?? 'visible' };
  const limit = step.timeout ?? fallback;
  if (!step.reload) return target.waitFor({ ...wanted, timeout: limit });
  const end = Date.now() + limit;
  for (let tries = 1; ; tries++) {
    const remaining = end - Date.now();
    try {
      return await target.waitFor({ ...wanted, timeout: Math.max(1, Math.min(step.reload, remaining)) });
    } catch (err) {
      if (err.name !== 'TimeoutError') throw err;
      // Browser timers can expire just before the wall-clock deadline. A
      // timeout covering the entire remaining budget is already the last try.
      if (remaining <= step.reload || Date.now() >= end) {
        throw new Error('Not ' + wanted.state + ' after ' + tries + (tries === 1 ? ' try' : ' tries') + ' in ' + limit + 'ms');
      }
      const response = await page.reload({ waitUntil: 'load' });
      if (response && response.status() >= 400) throw new Error('Reload returned HTTP ' + response.status());
    }
  }
}

async function absent(file, label) {
  await access(file).then(() => { throw new Error(label + ' already exists: ' + file); },
    err => { if (err.code !== 'ENOENT') throw err; });
}

// Everything that can be known before a browser opens. Batch runs call this
// for every entry first, so run 5 cannot fail on a missing flag.
export async function preflight(spec, output, options = {}) {
  if (options.window && process.platform !== 'win32') throw new Error('--window needs Windows');
  const headed = options.headed || options.window;
  if (spec.steps.some(s => s.action === 'manual') && (!headed || !process.stdin.isTTY)) {
    throw new Error('Manual checkpoints require --headed in an interactive terminal');
  }
  if (spec.steps.some(s => s.action === 'privateSignIn') && !headed) {
    throw new Error('Private sign-in requires --headed or --window for the person signing in');
  }
  if (spec.review?.profile.record.window && !options.window) {
    throw new Error(spec.review.profile.name + ' recordings need --window so the address bar is visible');
  }
  if (options.profile && options.browser && options.browser !== 'chrome') throw new Error('--profile requires Chrome');
  for (const actor of spec.actors ?? []) {
    if (!actor.profile) continue;
    await access(profilePath(actor.profile, actor.name)).catch(() => {
      throw new Error('Actor ' + actor.name + ' is not signed in. Run: itsademo login ' + actor.profile + ' --as ' + actor.name);
    });
  }
  await absent(output, 'Output');
  await absent(evidencePath(output), 'Run evidence');
  for (const outcome of spec.outcomes ?? []) {
    const lock = await readFile(outcome.lock, 'utf8').catch(err => { if (err.code === 'ENOENT') return null; throw err; });
    if (lock !== null) {
      throw new Error('Outcome ' + outcome.name + ' already happened or may have happened. Never repeat it to get a better take.' +
        '\n  Lock: ' + outcome.lock + '\n  Delete the lock only after you check that it did not happen.');
    }
  }
}

// The link on the confirmed element: the element itself, its nearest link,
// or the first link inside it. A link to another site, such as a public
// post, is kept without its query. A link inside the app being recorded
// can carry account IDs, so only its origin and SHA-256 are kept.
export async function readReceipt(target, appOrigins) {
  const href = await target.evaluate(el => (el.closest('a[href]') ?? el.querySelector('a[href]'))?.href ?? null);
  if (!href) throw new Error('receipt: link found no link on the confirmed element');
  const url = new URL(href);
  if (!['https:', 'http:'].includes(url.protocol)) throw new Error('receipt: link must be an HTTP(S) link');
  if (appOrigins.includes(url.origin)) return { origin: url.origin, sha256: createHash('sha256').update(url.href).digest('hex') };
  url.search = '';
  url.hash = '';
  url.username = '';
  url.password = '';
  return { url: url.href };
}

// Each outcome is not-run, unknown (the step started), submitted (the step
// finished) or confirmed (a later assert passed). A failure turns submitted
// into unknown: the outside change may exist without proof.
function outcomeLog(spec) {
  return (spec.outcomes ?? []).map(o => ({ name: o.name, state: 'not-run', step: null, submittedAt: null, confirmedAt: null, lock: o.lock }));
}

export async function record(spec, output, options = {}) {
  output = resolve(output);
  await preflight(spec, output, options);
  if (options.window) options = { ...options, headed: true };
  await mkdir(dirname(output), { recursive: true });
  const log = stepLog(spec.steps);
  const manifest = {
    itsademo: version, kind: 'run', status: 'failed', startedAt: new Date().toISOString(), finishedAt: null,
    scenario: { name: spec.name, file: spec.source?.file ?? null, sha256: spec.source?.sha256 ?? null },
    settings: { brand: spec.brand.name, viewport: spec.viewport, embedded: spec.embedded, zoom: spec.zoom,
      voice: spec.voice || false, captions: spec.captions, highlights: spec.highlights, window: Boolean(options.window),
      profile: Boolean(options.profile), headed: Boolean(options.headed), browser: options.browser ?? 'auto' },
    review: reviewSummary(spec.review), steps: log, outcomes: outcomeLog(spec), error: null, output: null,
  };
  const publicOutcomes = () => manifest.outcomes.map(({ lock, ...rest }) => rest);
  const finish = async status => {
    manifest.status = status;
    manifest.finishedAt = new Date().toISOString();
    const file = await writeEvidence(output, { ...manifest, outcomes: publicOutcomes() });
    options.onEvidence?.(file, manifest);
    return file;
  };
  let duration, secrets = new Map();
  try {
    // Asked before any browser records, so the take itself runs unattended.
    secrets = options.secrets ?? await gatherSecrets(spec.secrets, { scenario: spec.name });
    duration = await take(spec, output, { ...options, secrets }, log, manifest.outcomes);
  } catch (err) {
    err.message = hide(err.message, secrets);
    for (const outcome of manifest.outcomes) if (outcome.state === 'submitted') outcome.state = 'unknown';
    err.outcomes = manifest.outcomes;
    const partial = err instanceof PartialRecording;
    if (partial) manifest.output = await describeOutput(err.file, err.duration, spec.review);
    else manifest.error = scrub(err.message);
    err.evidence = await finish(partial ? 'partial' : 'failed').catch(() => undefined);
    throw err;
  }
  manifest.output = await describeOutput(output, duration, spec.review);
  await finish('complete');
  options.onOutcomes?.(manifest.outcomes);
  return duration;
}

async function take(spec, output, options, log, outcomes) {
  const tmp = await mkdtemp(join(dirname(output), '.itsademo-'));
  const draft = join(tmp, 'take.mp4');
  let browser, context, video, cast;
  try {
    const audio = await prepareNarration(spec);
    const handoff = {};
    const settings = options.window ? { viewport: null } : { viewport: spec.viewport, deviceScaleFactor: 1 };
    if (options.deviceSite || options.restrictPage) Object.assign(settings, { serviceWorkers: 'block', acceptDownloads: false });
    if (options.profile) {
      const site = new URL(spec.steps[0].url);
      const dir = profilePath(site);
      if (spec.steps.some(step => step.url && new URL(step.url).origin !== site.origin)) {
        throw new Error('Profile navigation must stay on the original site');
      }
      await access(dir).catch(() => { throw new Error('Run itsademo login ' + site.origin + ' first.'); });
      context = await chromium.launchPersistentContext(dir, {
        ...settings, channel: 'chrome', executablePath: process.env.ITSADEMO_CHROME,
        headless: !options.headed, chromiumSandbox: true,
      });
      await context.route('**/*', route => {
        const req = route.request();
        if (req.isNavigationRequest()) {
          const dest = new URL(req.url());
          if (dest.origin !== site.origin && dest.origin !== handoff.origin) return route.abort();
        }
        return route.continue();
      });
    } else {
      browser = options.launchBrowser ? await options.launchBrowser() : await launch(options.browser, options.headed);
      context = await browser.newContext(settings);
    }
    context.setDefaultTimeout(spec.timeout);
    const color = spec.brand.highlight;
    const page = context.pages()[0] ?? await context.newPage();
    const checkSite = options.deviceSite ? await restrictDocuments(context, page, options.deviceSite)
      : await options.restrictPage?.(context, page);
    if (options.window) await fitWindow(page, spec.viewport);
    const last = spec.steps.at(-1);
    const control = last.action === 'privateSignIn' ? await prepareCheckpoint(page, last) : undefined;
    await context.addInitScript(installCursor, { highlights: spec.highlights, color });
    if (options.preparedStart) await page.evaluate(installCursor, { highlights: spec.highlights, color });
    const helper = options.window && await compileCapture(tmp);
    const badge = spec.presentation ? undefined : await watermarkOverlay(spec.viewport, tmp);
    video = recorder(draft, spec.viewport, helper, badge);
    cast = await openActors(spec, options);
    const state = { pages: [page], video, color, handoff, control, viewport: spec.viewport, timeout: spec.timeout,
      secrets: options.secrets ?? new Map(), actors: cast.actors, preparedStart: options.preparedStart,
      position: { x: spec.viewport.width * .54, y: spec.viewport.height * .65 } };
    state.timeline = timeline(video, audio);
    if (spec.presentation) state.camera = camera(spec, video, Boolean(options.window));
    let appOnly = false;
    for (const [n, step] of spec.steps.entries()) {
      const entry = log[n];
      if (step.number === 1) {
        options.onScene?.(step);
        if (state.camera) {
          await state.timeline.settle();
          await state.camera.scene(step);
        }
      }
      const began = Date.now();
      const outcome = step.outcome && outcomes.find(o => o.name === step.outcome);
      try {
        video.check();
        if (outcome) {
          // Claim the lock before acting, so a crash mid-click still blocks a repeat.
          await writeFile(outcome.lock, JSON.stringify({ outcome: outcome.name, scenario: spec.name,
            output: output.split(/[\\/]/).pop(), at: new Date().toISOString() }) + '\n', { flag: 'wx' }).catch(err => {
            if (err.code === 'EEXIST') throw new Error('Outcome ' + outcome.name + ' is already locked. Nothing was done.');
            throw err;
          });
          Object.assign(outcome, { state: 'unknown', step: step.scene + ' / step ' + step.number, submittedAt: new Date().toISOString() });
        }
        const hidden = (!spec.highlights && step.action === 'highlight') ||
          (!spec.zoom && ['focus', 'wide'].includes(step.action));
        if (hidden) await sleep(step.duration);
        else if (step.actor) await performActor(step, state);
        else if (await perform(step, state) === 'app-only') appOnly = true;
        video.check();
        if (outcome) outcome.state = 'submitted';
        if (step.confirms && !hidden) {
          const confirmed = outcomes.find(o => o.name === step.confirms);
          if (step.receipt) {
            const origins = [...new Set(spec.steps.filter(s => s.action === 'navigate').map(s => new URL(s.url).origin))];
            const where = step.actor ? state.actors.get(step.actor).page : state.pages.at(-1);
            confirmed.receipt = await readReceipt(locate(where, step.target), origins);
          }
          if (confirmed.state === 'submitted') Object.assign(confirmed, { state: 'confirmed', confirmedAt: new Date().toISOString() });
        }
        entry.status = hidden ? 'skipped' : appOnly ? 'partial' : 'done';
        entry.ms = Date.now() - began;
      } catch (err) {
        entry.status = 'failed';
        entry.ms = Date.now() - began;
        const message = hide(err.message.split('Call log:')[0].trim(), state.secrets).replace(/(https?:\/\/[^\s?#]+)[?#][^\s]*/g, '$1');
        throw new Error(step.scene + ' / step ' + step.number + ' (' + step.action + (step.actor ? ', ' + step.actor : '') + '): ' + message);
      }
    }
    await state.timeline.settle();
    if (!appOnly && last.capture !== 'still') await sleep(650);
    let duration = await video.finish();
    if (checkSite) checkSite();
    let source = draft, cues = state.timeline.cues, captions = spec.captions;
    await closeActors(cast);
    cast = undefined;
    if (appOnly || state.camera) {
      await context.close();
      context = undefined;
    }
    if (state.camera) {
      console.log('  Rendering camera moves and title cards…');
      const { compose } = await import('./presentation.js');
      const presentationSpec = appOnly ? { ...spec, presentation: { ...spec.presentation, outro: undefined } } : spec;
      const result = await compose(tmp, draft, presentationSpec, state.camera, cues);
      source = result.file;
      duration = result.duration;
      cues = cues.map(cue => ({ ...cue, start: cue.start + result.offset, end: cue.end + result.offset }));
      if (captions === 'burn') captions = 'off'; // Already drawn by the presentation renderer.
    }
    const movie = await render(tmp, source, duration, cues, captions);
    if (appOnly) throw new PartialRecording(await saveAppFootage(movie, output), duration);
    await copyFile(movie, output, constants.COPYFILE_EXCL);
    return duration;
  } finally {
    await video?.abort();
    await closeActors(cast);
    await context?.close().catch(() => {});
    await browser?.close().catch(() => {});
    await rm(tmp, { recursive: true, force: true });
  }
}
