import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { chromium } from 'playwright';
import { loadScenario } from '../src/scenario.js';
import { askPage, gatherSecrets, hide } from '../src/secrets.js';

const exec = promisify(execFile);
const VALUE = 'Tr0ub4dor&3-not-real';
const cli = (env, ...args) => exec(process.execPath, [resolve('bin/itsademo.js'), ...args],
  { timeout: 60000, env: { ...process.env, ...env } });

async function workspace(t) {
  const dir = await mkdtemp(join(tmpdir(), 'itsademo secret '));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

// A fake identity check: it shows OK only when the password matches.
const check = `<!doctype html><label>Password <input type="password" id="pw"></label>
<label>Name <input id="name"></label>
<button id="go">Verify</button><p id="out"></p>
<script>go.onclick = () => { out.textContent = pw.value === ${JSON.stringify(VALUE)} ? 'Verified' : 'Wrong'; };</script>`;

const steps = target => [
  { action: 'navigate', url: 'check.html' },
  { action: 'type', target: { label: target }, secret: 'app-password' },
  { action: 'click', target: { role: 'button', name: 'Verify' } },
  { action: 'assert', target: { text: 'Verified' } },
];

test('a secret is typed into a password box and never stored', async t => {
  const dir = await workspace(t);
  await writeFile(join(dir, 'check.html'), check);
  const input = join(dir, 'check.json');
  await writeFile(input, JSON.stringify({ name: 'Check', timeout: 3000, steps: steps('Password') }));
  const spec = await loadScenario(input);
  assert.deepEqual(spec.secrets, ['app-password']);
  const { stdout } = await cli({ ITSADEMO_SECRET_APP_PASSWORD: VALUE }, 'record', input, '-o', join(dir, 'take.mp4'));
  assert.ok(!stdout.includes(VALUE));
  for (const name of await readdir(dir)) {
    if (name.endsWith('.mp4') || name === 'check.html') continue; // The fake app holds the answer.
    assert.ok(!(await readFile(join(dir, name), 'utf8')).includes(VALUE), name + ' holds the secret');
  }
});

test('a secret is refused by a visible text box', async t => {
  const dir = await workspace(t);
  await writeFile(join(dir, 'check.html'), check);
  const input = join(dir, 'check.json');
  await writeFile(input, JSON.stringify({ name: 'Check', timeout: 3000, steps: steps('Name') }));
  await assert.rejects(cli({ ITSADEMO_SECRET_APP_PASSWORD: VALUE }, 'record', input, '-o', join(dir, 'take.mp4')),
    err => /can only go into a password box\. Nothing was typed\./.test(err.stderr) && !err.stderr.includes(VALUE));
  const runs = (await readdir(dir)).filter(name => name.endsWith('.run.json'));
  assert.equal(runs.length, 1);
  assert.ok(!(await readFile(join(dir, runs[0]), 'utf8')).includes(VALUE));
});

test('secrets are checked in the script', async t => {
  const dir = await workspace(t);
  const bad = async (step, pattern) => {
    const file = join(dir, 'bad.json');
    await writeFile(file, JSON.stringify({ name: 'Bad', steps: [{ action: 'navigate', url: 'check.html' }, step] }));
    await assert.rejects(loadScenario(file), pattern);
  };
  await bad({ action: 'type', target: { label: 'Password' }, text: 'x', secret: 'app-password' }, /text or secret, not both/);
  await bad({ action: 'type', target: { label: 'Password' }, secret: 'APP_PASSWORD' }, /short name/);
  await bad({ action: 'click', target: { label: 'Password' }, secret: 'app-password' }, /unexpected field secret/);
});

test('saved secrets are reused, new ones are asked once and remembered on request', async () => {
  const saved = new Map([['old', 'one']]);
  const store = { name: 'Test store', get: async k => saved.get(k) ?? null, set: async (k, v) => { saved.set(k, v); } };
  const asked = [];
  const ask = async (keys, options) => { asked.push({ keys, options }); return { values: { new: 'two' }, remember: false }; };
  const values = await gatherSecrets(['old', 'new'], { scenario: 'S', store, ask });
  assert.deepEqual([...values], [['old', 'one'], ['new', 'two']]);
  assert.deepEqual(asked[0].keys, ['new']);
  assert.equal(asked[0].options.canRemember, true);
  assert.ok(!saved.has('new'), 'not remembered when the box is clear');
  await assert.rejects(gatherSecrets(['gone'], { store, ask: async () => null }), /No gone was given\. Nothing was recorded\./);
  // No system store: still asked, used once, never remembered.
  const once = await gatherSecrets(['x'], { store: null, ask: async (k, o) => (assert.equal(o.canRemember, false), { values: { x: 'y' }, remember: true }) });
  assert.equal(once.get('x'), 'y');
  assert.equal(hide('pw y in text', once), 'pw [secret] in text');
});

test('the question page returns the typed values', async t => {
  const browser = await chromium.launch({ channel: 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const answer = new Promise(resolve => page.exposeFunction('itsademoAnswer', resolve));
  await page.setContent(askPage(['rocketease-password'], { scenario: 'Promote <b>', canRemember: true, storeName: 'Keychain' }));
  assert.equal(await page.locator('b').count(), 0, 'text is escaped');
  await page.getByLabel('Rocketease password').fill(VALUE);
  await page.getByRole('button', { name: 'Continue' }).click();
  assert.deepEqual(await answer, { values: { 'rocketease-password': VALUE }, remember: true });
});
