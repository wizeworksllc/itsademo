import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { loadScenario } from '../src/scenario.js';

const exec = promisify(execFile);
const cli = (...args) => exec(process.execPath, [resolve('bin/itsademo.js'), ...args], { timeout: 60000 });

// A fake reply box. "Send" shows Sent, or nothing when the server "fails".
const page = sent => `<!doctype html><button onclick="this.disabled=true;
  setTimeout(()=>{out.textContent='${sent}'},200)">Send</button><p id="out"></p>`;

async function workspace(t) {
  const dir = await mkdtemp(join(tmpdir(), 'itsademo outcome '));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

const scenario = { name: 'Reply', timeout: 1500, steps: [
  { action: 'navigate', url: 'index.html' },
  { action: 'click', target: { role: 'button', name: 'Send' }, outcome: 'reply-sent' },
  { action: 'assert', target: { text: 'Sent' }, confirms: 'reply-sent' },
] };

test('a confirmed outcome is recorded once and locked against any repeat', async t => {
  const dir = await workspace(t);
  await writeFile(join(dir, 'index.html'), page('Sent'));
  const input = join(dir, 'reply.json');
  await writeFile(input, JSON.stringify(scenario));
  assert.match((await cli('validate', input)).stdout, /Outcome reply-sent · Reply, step 2 · not yet run/);
  const { stdout } = await cli('record', input, '-o', join(dir, 'one.mp4'));
  assert.match(stdout, /Outcome reply-sent: confirmed\. Lock: .*reply\.reply-sent\.lock/);
  const evidence = JSON.parse(await readFile(join(dir, 'one.run.json'), 'utf8'));
  assert.equal(evidence.outcomes.length, 1);
  assert.equal(evidence.outcomes[0].state, 'confirmed');
  assert.equal(evidence.outcomes[0].step, 'Reply / step 2');
  assert.ok(!('lock' in evidence.outcomes[0]), 'evidence keeps no local paths');
  const lock = JSON.parse(await readFile(join(dir, 'reply.reply-sent.lock'), 'utf8'));
  assert.deepEqual([lock.outcome, lock.output], ['reply-sent', 'one.mp4']);
  assert.match((await cli('validate', input)).stdout, /LOCKED, already happened/);
  // A second take is refused before any browser opens.
  await assert.rejects(cli('record', input, '-o', join(dir, 'two.mp4')), /Outcome reply-sent already happened/);
  assert.ok(!(await readdir(dir)).some(name => name.startsWith('two')));
});

test('an outcome without proof is unknown, stays locked and stops a batch', async t => {
  const dir = await workspace(t);
  await writeFile(join(dir, 'index.html'), page('Failed'));
  await writeFile(join(dir, 'reply.json'), JSON.stringify(scenario));
  await writeFile(join(dir, 'other.json'), JSON.stringify({ name: 'Other', steps: [{ action: 'navigate', url: 'index.html' }] }));
  await writeFile(join(dir, 'batch.yaml'), 'name: Two\nonFailure: continue\nout: out\nruns:\n  - scenario: reply.json\n  - scenario: other.json\n');
  await assert.rejects(cli('batch', join(dir, 'batch.yaml')), err =>
    /Unknown outcome: reply-sent\. Check it before any other run\. Batch stopped\./.test(err.stdout) &&
    /0 complete · 0 partial · 1 failed · 1 not run/.test(err.stdout));
  const report = JSON.parse(await readFile(join(dir, 'out', 'batch.batch.json'), 'utf8'));
  assert.deepEqual(report.runs[0].outcomes, [{ name: 'reply-sent', state: 'unknown' }]);
  const [failed] = (await readdir(join(dir, 'out'))).filter(name => name.startsWith('reply.failed-'));
  const evidence = JSON.parse(await readFile(join(dir, 'out', failed), 'utf8'));
  assert.equal(evidence.outcomes[0].state, 'unknown');
  await assert.rejects(cli('record', join(dir, 'reply.json'), '-o', join(dir, 'again.mp4')), err =>
    /already happened or may have happened/.test(err.stderr));
});

test('the single CLI run names an unknown outcome on failure', async t => {
  const dir = await workspace(t);
  await writeFile(join(dir, 'index.html'), page('Failed'));
  await writeFile(join(dir, 'reply.json'), JSON.stringify(scenario));
  await assert.rejects(cli('record', join(dir, 'reply.json'), '-o', join(dir, 'x.mp4')), err =>
    /Outcome reply-sent is UNKNOWN\. It may have happened\. Check the site before any retry\./.test(err.stderr));
});

test('outcome rules are checked before a browser opens', async t => {
  const dir = await workspace(t);
  const file = join(dir, 'bad.json');
  const write = steps => writeFile(file, JSON.stringify({ name: 'Bad', steps: [{ action: 'navigate', url: 'a.html' }, ...steps] }));
  const send = { action: 'click', target: { text: 'Send' }, outcome: 'sent' };
  await write([send]);
  await assert.rejects(loadScenario(file), /outcome sent needs a later assert with confirms: sent/);
  await write([{ action: 'assert', target: { text: 'x' }, confirms: 'sent' }, send]);
  await assert.rejects(loadScenario(file), /confirms sent, but no earlier step has that outcome/);
  await write([send, { ...send }, { action: 'assert', target: { text: 'x' }, confirms: 'sent' }]);
  await assert.rejects(loadScenario(file), /outcome sent is named twice/);
  await write([{ ...send, outcome: 'Sent It' }]);
  await assert.rejects(loadScenario(file), /outcome must be a short name/);
  await write([{ action: 'assert', target: { text: 'x' }, outcome: 'sent' }]);
  await assert.rejects(loadScenario(file), /unexpected field outcome/);
});

test('a batch cannot run the same outcome twice', async t => {
  const dir = await workspace(t);
  await writeFile(join(dir, 'index.html'), page('Sent'));
  await writeFile(join(dir, 'reply.json'), JSON.stringify(scenario));
  await writeFile(join(dir, 'batch.yaml'), 'name: Twice\nruns:\n  - { scenario: reply.json, out: a.mp4 }\n  - { scenario: reply.json, out: b.mp4 }\n');
  await assert.rejects(cli('validate', join(dir, 'batch.yaml')), /run 2 .*another run also performs outcome reply-sent/s);
});

test('a receipt keeps a public link in full and an app link only as a fingerprint', async t => {
  const dir = await workspace(t);
  const { createServer } = await import('node:http');
  const html = `<!doctype html><button onclick="this.disabled=true;setTimeout(()=>{out.hidden=false},200)">Send</button>
    <div id="out" hidden><p class="public"><a href="https://social.example/@wizeworks/post/123?utm=x#top">View post</a></p>
    <p class="app"><a href="/app/ws-42/posts/77">Open receipt</a></p><p class="plain">Sent</p></div>`;
  const server = createServer((req, res) => res.writeHead(200, { 'Content-Type': 'text/html' }).end(html));
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  t.after(() => server.close());
  const origin = 'http://127.0.0.1:' + server.address().port;
  const write = (name, css) => writeFile(join(dir, name + '.json'), JSON.stringify({ name, timeout: 1500, steps: [
    { action: 'navigate', url: origin + '/' },
    { action: 'click', target: { role: 'button', name: 'Send' }, outcome: 'sent' },
    { action: 'assert', target: { css }, confirms: 'sent', receipt: 'link' },
  ] }));
  await write('public', '.public');
  const { stdout } = await cli('record', join(dir, 'public.json'), '-o', join(dir, 'public.mp4'));
  assert.match(stdout, /Receipt: https:\/\/social\.example\/@wizeworks\/post\/123\n/);
  const pub = JSON.parse(await readFile(join(dir, 'public.run.json'), 'utf8')).outcomes[0];
  assert.deepEqual([pub.state, pub.receipt], ['confirmed', { url: 'https://social.example/@wizeworks/post/123' }]);
  await write('app', '.app a');
  await cli('record', join(dir, 'app.json'), '-o', join(dir, 'app.mp4'));
  const appText = await readFile(join(dir, 'app.run.json'), 'utf8');
  const app = JSON.parse(appText).outcomes[0];
  assert.equal(app.receipt.origin, origin);
  assert.match(app.receipt.sha256, /^[0-9a-f]{64}$/);
  assert.doesNotMatch(appText, /ws-42/, 'the app link itself is never stored');
  // No link on the element: the outcome stays unknown.
  await write('plain', '.plain');
  await assert.rejects(cli('record', join(dir, 'plain.json'), '-o', join(dir, 'plain.mp4')), err =>
    /receipt: link found no link/.test(err.stderr) && /Outcome sent is UNKNOWN/.test(err.stderr));
  await writeFile(join(dir, 'bad.json'), JSON.stringify({ name: 'Bad', steps: [{ action: 'navigate', url: 'a.html' },
    { action: 'assert', target: { text: 'x' }, receipt: 'link' }] }));
  await assert.rejects(loadScenario(join(dir, 'bad.json')), /receipt requires confirms/);
});
