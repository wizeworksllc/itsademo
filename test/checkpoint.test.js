import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright';
import { recorder } from '../src/recorder.js';
import { loadScenario } from '../src/scenario.js';
import { locate } from '../src/locator.js';
import { PartialRecording, record } from '../src/run.js';
import { guardCallback, prepareCheckpoint, previewSignIn } from '../src/signin.js';
import { createServer } from 'node:http';

const exec = promisify(execFile);
const viewport = { width: 800, height: 480 };
const demo = 'examples/rocketease-facebook-consent.yaml';

test('both Facebook scenarios select Meta only in the Connect account menu', async t => {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const label = 'Meta (Facebook & Instagram)';
  await page.setContent(`
    <aside aria-label="Connection health"><span>${label}</span></aside>
    <div role="menu" aria-label="Other"><span>${label}</span></div>
    <div role="menu" aria-label="Connect account">
      <button role="menuitem" onclick="this.dataset.clicked='yes'">
        <span><svg role="img" aria-label="Facebook"></svg>${label}</span>
      </button>
    </div>`);
  assert.equal(await page.getByText(label, {exact:true}).count(), 3);
  for (const file of [demo, 'examples/rocketease-facebook-preview.yaml']) {
    const step = (await loadScenario(file)).steps.at(-1);
    const target = locate(page, step.target);
    assert.equal(await target.count(), 1);
    await target.click({timeout:2000});
    assert.equal(await page.getByRole('menuitem').getAttribute('data-clicked'), 'yes');
    await page.getByRole('menuitem').evaluate(el => { delete el.dataset.clicked; });
  }
});

test('private sign-in rejects unattended recording before opening the app', async () => {
  const spec = await loadScenario(demo);
  await assert.rejects(record(spec, 'unused.mp4'), /requires --headed/);
});

test('provider returns are stopped before reaching the app, including a server redirect', async t => {
  let returns = 0;
  const server = createServer((req,res) => {
    if (req.url === '/redirect') return res.writeHead(302,{location:'/callback?simulated=1'}).end();
    if (req.url.startsWith('/callback')) returns++;
    res.writeHead(200,{'content-type':'text/html'}).end('<a href="/redirect">Redirect</a><a href="/callback">Direct</a>');
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({channel:'chrome',chromiumSandbox:true});
  t.after(()=>browser.close());
  const context = await browser.newContext();
  await context.route('**/*',route=>route.continue());
  const page = await context.newPage();
  const handoff = {};
  await guardCallback(page,origin+'/callback',handoff);
  await page.goto(origin);
  for (const name of ['Direct','Redirect']) {
    handoff.stopped = false;
    const link = page.getByRole('link',{name,exact:true});
    await link.click({noWaitAfter:true, timeout:3000});
    for (let i=0; i<40 && !handoff.stopped; i++) await sleep(50);
    assert.equal(handoff.stopped,true,name);
    await sleep(150);
    assert.equal(returns,0);
    assert.equal(page.url(),origin+'/');
    assert.equal(await link.isVisible(),true);
  }
});

test('an instant popup redirect can save a separate app-only movie before any provider page loads', {timeout:20000}, async t => {
  let returns = 0;
  const server = createServer((req, res) => {
    if (req.url === '/hop') return res.writeHead(302, { location: '/callback?mock=private' }).end();
    if (req.url.startsWith('/callback')) returns++;
    res.writeHead(200, { 'content-type': 'text/html' }).end(
      '<body style="background:lime"><a target="_blank" href="/hop" onclick="document.body.style.background=\'red\'">Open</a>');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const dir = await mkdtemp(join(tmpdir(), 'app-only-'));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const existing = join(dir, 'take-app-only.mp4');
  await writeFile(existing, 'older recording');
  const spec = await loadScenario(demo);
  spec.viewport = viewport;
  spec.steps = [
    { action:'navigate', url:'http://127.0.0.1:' + server.address().port, number:1, scene:'Local' },
    { ...spec.steps.at(-1), target:{text:'Open'}, origin:'https://provider.test', callbackPath:'/callback' },
  ];
  // Use an isolated headless test window so the test can operate the real controls.
  const browser = await chromium.launch({ channel:'chrome', chromiumSandbox:true });
  t.after(() => browser.close());
  const context = await browser.newContext({viewport});
  t.mock.method(chromium, 'launch', async () => browser);
  t.mock.method(browser, 'newContext', async () => context);
  const pages = [];
  context.on('page', page => pages.push(page));
  const result = record(spec, join(dir, 'take.mp4'), {headed:true});
  result.catch(() => {});
  for (let i = 0; i < 80 && pages.length < 2; i++) await sleep(50);
  const controls = pages[1];
  assert.ok(controls);
  await controls.locator('#start:enabled').click({timeout:4000});
  await controls.getByRole('button', {name:'Save app footage'}).click({timeout:6000});
  const saved = join(dir, 'take-app-only-2.mp4');
  await assert.rejects(result, err => err instanceof PartialRecording && err.file === saved &&
    err.duration > 0 && !err.message.includes('mock='));
  assert.equal(returns, 0);
  const files = (await readdir(dir)).sort();
  assert.deepEqual(files.filter(f => f.endsWith('.mp4')), ['take-app-only-2.mp4', 'take-app-only.mp4']);
  const [evidence] = files.filter(f => /^take\.partial-.*\.run\.json$/.test(f));
  assert.ok(evidence, 'a partial take records its own evidence');
  const manifest = JSON.parse(await readFile(join(dir, evidence), 'utf8'));
  assert.equal(manifest.status, 'partial');
  assert.equal(manifest.output.file, 'take-app-only-2.mp4');
  assert.equal(files.length, 3);
  assert.equal(await readFile(existing, 'utf8'), 'older recording');
  const {stdout} = await exec('ffmpeg', ['-v','error','-i',saved,'-vf','scale=1:1',
    '-pix_fmt','rgb24','-f','rawvideo','-'], {encoding:'buffer'});
  assert.ok(stdout.length > 0);
  for (let i = 0; i < stdout.length; i += 3) {
    assert.ok(stdout[i] < 50 && stdout[i+1] > 200 && stdout[i+2] < 50, 'only the green app was recorded');
  }
});

test('the menu walkthrough stops at hover without clicking a provider', async () => {
  const {steps} = await loadScenario('examples/rocketease-connect-menu.yaml');
  assert.deepEqual(steps.map(step => step.action),
    ['navigate','caption','pause','click','assert','caption','hover','assert']);
  assert.deepEqual(steps[3].target, {role:'button', name:'Connect account'});
  assert.deepEqual(steps[6].target, (await loadScenario(demo)).steps.at(-1).target);
});

for (const mode of ['redirect', 'popup', 'cancel', 'navigation', 'close-before-start', 'return-before-consent', 'popup-return-save', 'return-after-match', 'pending-return', 'still', 'still-popup']) {
  test('private checkpoint · ' + mode, { timeout: 20000 }, async t => {
    const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true });
    t.after(() => browser.close());
    const context = await browser.newContext({ viewport });
    context.setDefaultTimeout(4000);
    const popup = mode === 'popup' || mode === 'popup-return-save' || mode === 'still-popup';
    const step = (await loadScenario(demo)).steps.at(-1);
    assert.equal(step.capture, 'still');
    if (!mode.startsWith('still')) delete step.capture;
    step.origin = 'https://provider.test';
    step.duration = 1100;
    // All navigation is fulfilled in memory. Red represents a private page.
    await context.route('**/*', route => route.fulfill({ contentType: 'text/html',
      body: route.request().url().startsWith(step.origin)
        ? '<body style="background:red"><h1>Review permissions</h1><input type="password">'
        : '<body style="background:white"><a href="https://provider.test/login?session=private" ' +
          (popup ? 'target="_blank"' : '') + '>Open</a>',
    }));
    const page = await context.newPage();
    const opened = context.waitForEvent('page');
    const preparing = prepareCheckpoint(page, step);
    const controls = await opened;
    await controls.locator('#start:enabled').waitFor();
    assert.equal(await controls.title(), 'ItsaDemo! · Paused');
    assert.equal(await controls.getByRole('heading', {name:'Stop at the permissions screen'}).isVisible(), true);
    assert.equal(await controls.locator('#resume').isVisible(), false);
    assert.equal(await controls.locator('#save').isVisible(), false);
    assert.equal(await controls.locator('#details').isVisible(), false);
    assert.equal(page.url(), 'about:blank');
    if (mode === 'close-before-start') {
      const closed = assert.rejects(preparing, /controls closed/);
      await controls.close();
      await closed;
      assert.equal(page.url(), 'about:blank');
      return;
    }
    assert.equal(await controls.isChecked('#follow'), false);
    if (mode === 'redirect') await controls.check('#follow');
    await controls.locator('#start').click();
    assert.equal(await preparing,controls);
    await page.goto('https://workspace.test/');
    const dir = await mkdtemp(join(tmpdir(), 'checkpoint-'));
    const path = join(dir, 'proof.mp4');
    const video = recorder(path, viewport);
    t.after(async () => { await video.abort(); await rm(dir, {recursive:true,force:true}); });
    await video.follow(page);
    await sleep(200);
    const handoff = {};
    const state = { video, viewport, handoff, control:controls, timeout:4000, timeline:{ settle: async () => {} } };
    const logs = t.mock.method(console, 'log');
    const matched = () => logs.mock.calls.some(call => call.arguments[0]?.includes('Possible permissions screen detected'));
    const result = previewSignIn(page, page.getByText('Open'), step, state);
    result.catch(() => {}); // attach immediately while simulating the operator
    const resume = controls.getByRole('button',{name:'Record permissions'});
    await resume.waitFor();
    const provider = context.pages().find(p => p.url().startsWith(step.origin));
    assert.ok(provider);
    const frozen = video.time();
    if (mode === 'pending-return') {
      await provider.setContent('<h1>Review permissions</h1>');
      await controls.getByRole('heading', {name:'Review the permissions screen'}).waitFor();
      // Deliver a blocked return immediately as the trusted click reaches the runner.
      const evaluate = controls.evaluate.bind(controls);
      t.mock.method(controls, 'evaluate', async (...args) => {
        const decision = await evaluate(...args);
        if (decision === 'resume') handoff.stopped = true;
        return decision;
      });
      await resume.click();
      await controls.getByText(/Record permissions was clicked, but/).waitFor();
      assert.equal(video.time(), frozen);
      await controls.locator('#discard').click();
      await assert.rejects(result, /Recording discarded/);
      return;
    }
    if (['return-before-consent','popup-return-save','return-after-match'].includes(mode)) {
      if (mode === 'return-after-match') {
        await provider.setContent('<body style="background:blue"><h1>Review permissions</h1>');
        await controls.getByRole('heading', {name:'Review the permissions screen'}).waitFor();
        assert.equal(await controls.title(), 'ItsaDemo! · Review permissions');
        assert.ok(matched());
        await sleep(550);
        assert.equal(video.time(),frozen);
        // A previous match cannot authorize capture after the page changes.
        await provider.setContent('<input type="password"><h1>Review permissions</h1>');
        await controls.getByRole('heading', {name:'Sign in privately'}).waitFor();
        assert.equal(await controls.title(), 'ItsaDemo! · Paused');
        await resume.click();
        await controls.getByText(/Still paused/).waitFor();
      }
      await provider.evaluate(() => { location.href = 'https://workspace.test/api/connect/meta/callback?mock=private'; });
      await controls.getByText('ItsaDemo stopped the return').waitFor();
      const observation = await controls.locator('#observation').innerText();
      assert.match(observation, mode === 'return-after-match'
        ? /Record permissions was clicked earlier.*longest permissions match/ : /No recording request.*didn’t detect/);
      assert.ok(logs.mock.calls.every(call => !/mock=|session=/.test(call.arguments.join(' '))));
      assert.equal(await resume.isVisible(),false);
      assert.equal(await controls.locator('#details').isVisible(),false);
      assert.equal(await controls.locator('#save').isVisible(),true);
      assert.equal(video.time(),frozen);
      if (mode === 'popup-return-save') {
        await controls.locator('#save').click();
        assert.equal(await result, 'app-only');
        assert.equal(video.time(), frozen);
        await video.finish();
        const {stdout} = await exec('ffmpeg', ['-v','error','-i',path,'-vf','scale=1:1',
          '-pix_fmt','rgb24','-f','rawvideo','-'], {encoding:'buffer'});
        assert.ok(stdout.length && stdout.every(value => value > 220), 'only white workspace frames');
      } else {
        await controls.locator('#discard').click();
        await assert.rejects(result,err=>/stopped the provider return/.test(err.message) && !err.message.includes('mock='));
      }
      assert.deepEqual(handoff,{});
      return;
    }
    if (mode === 'cancel') {
      await controls.locator('#discard').click();
      await assert.rejects(result, /discarded/);
      assert.deepEqual(handoff,{});
      return;
    }
    await resume.click();
    await controls.getByText(/Still paused/).waitFor();
    assert.equal(matched(), false, 'a login field prevents a permissions match');
    assert.equal(video.time(),frozen);
    await provider.setContent('<body style="background:blue"><h1>Review permissions</h1><button>Allow</button>');
    await sleep(200);
    assert.equal(video.time(),frozen, 'a marker alone cannot resume capture');
    if (mode === 'redirect') {
      await controls.locator('#return-tip:has-text("Check the provider tab")').waitFor();
      await controls.waitForFunction(() => document.visibilityState === 'visible');
      assert.equal(video.time(), frozen, 'returning to the controls must not start capture');
    }
    await resume.click();
    await resultIfClosed(controls);
    if (mode.startsWith('still')) {
      assert.ok(provider.isClosed());
      await result;
      const seconds = await video.finish();
      assert.ok(seconds >= frozen / 1000 + 1.09 && seconds < frozen / 1000 + 1.45);
      const { stdout } = await exec('ffmpeg', ['-v','error','-i',path,'-vf',
        'crop=10:10:400:240,scale=1:1','-pix_fmt','rgb24','-f','rawvideo','-'], { encoding:'buffer' });
      const pixels = Array.from({length:stdout.length/3}, (_,i) => stdout.subarray(3*i,3*i+3));
      assert.ok(pixels.slice(-32).every(([r,g,b])=>r<50 && g<50 && b>200));
      assert.ok(!pixels.some(([r,g,b])=>r>200 && g<50 && b<50));
      return;
    }
    if (mode === 'navigation') {
      await sleep(250);
      await provider.goto('https://provider.test/login?secret=forbidden');
      await assert.rejects(result, err => /discarded/.test(err.message) && !err.message.includes('forbidden'));
      return;
    }
    await sleep(400);
    await provider.evaluate(() => { document.body.style.background = 'lime'; });
    await result;
    await video.finish();
    assert.deepEqual(handoff,{});
    const { stdout } = await exec('ffmpeg', ['-v','error','-i',path,'-vf',
      'crop=10:10:400:240,scale=1:1','-pix_fmt','rgb24','-f','rawvideo','-'], { encoding:'buffer' });
    const pixels = Array.from({length:stdout.length/3}, (_,i) => stdout.subarray(3*i,3*i+3));
    assert.ok(pixels[0].every(v=>v>220));
    assert.ok(pixels.some(([r,g,b]) => r<50 && g<50 && b>200), 'first consent frame');
    assert.ok(pixels.at(-1)[1]>200 && pixels.at(-1)[2]<50, 'live changes are recorded');
    assert.ok(!pixels.some(([r,g,b]) => r>200 && g<50 && b<50), 'no private frames');
  });
}

async function resultIfClosed(tab) {
  if (!tab.isClosed()) await tab.waitForEvent('close', {timeout:4000});
}
