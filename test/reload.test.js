import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';
import { loadScenario } from '../src/scenario.js';

const exec = promisify(execFile);
const cli = (...args) => exec(process.execPath, [resolve('bin/itsademo.js'), ...args], { timeout: 60000 });

// A page whose result appears only after a background job, like the
// RocketEase Inbox: the page never repaints, so only a reload shows it.
async function slowJob(t, readyOn) {
  const dir = await mkdtemp(join(tmpdir(), 'itsademo reload '));
  let loads = 0;
  const server = createServer((req, res) => {
    if (req.url !== '/') return res.writeHead(404).end();
    loads++;
    res.writeHead(200, { 'Content-Type': 'text/html' })
      .end('<h1>Inbox</h1><p>' + (loads >= readyOn ? 'Sent' : 'Sending…') + '</p><p>Load ' + loads + '</p>');
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  t.after(async () => { server.close(); await rm(dir, { recursive: true, force: true }); });
  return { dir, url: 'http://127.0.0.1:' + server.address().port + '/', loads: () => loads };
}

test('assert with reload reloads until a background result appears', async t => {
  const job = await slowJob(t, 3);
  const input = join(job.dir, 'reload.json'), output = join(job.dir, 'reload.mp4');
  await writeFile(input, JSON.stringify({ name: 'Reload', timeout: 2000, steps: [
    { action: 'navigate', url: job.url },
    { action: 'assert', target: { text: 'Sent' }, reload: 1000, timeout: 10000 },
    { action: 'reload' },
    { action: 'assert', target: { text: 'Load 4' } },
  ] }));
  await cli('record', input, '-o', output);
  assert.equal(job.loads(), 4, 'two reloads while waiting, then one reload action');
  const evidence = JSON.parse(await readFile(join(job.dir, 'reload.run.json'), 'utf8'));
  assert.equal(evidence.status, 'complete');
  assert.deepEqual(evidence.steps.map(step => step.status), ['done', 'done', 'done', 'done']);
});

test('a reload wait stops at its timeout and says how many tries it made', async t => {
  const job = await slowJob(t, Infinity);
  const input = join(job.dir, 'never.json');
  await writeFile(input, JSON.stringify({ name: 'Never', steps: [
    { action: 'navigate', url: job.url },
    { action: 'waitFor', target: { text: 'Sent' }, reload: 1000, timeout: 2500 },
  ] }));
  await assert.rejects(cli('record', input, '-o', join(job.dir, 'never.mp4')),
    err => /Never \/ step 2 \(waitFor\): Not visible after 3 tries in 2500ms/.test(err.stderr));
  assert.ok(job.loads() >= 3 && job.loads() <= 4);
  assert.ok(!(await readdir(job.dir)).includes('never.mp4'));
});

test('reload settings are checked before a browser opens', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'itsademo reload '));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'bad.json');
  const write = step => writeFile(file, JSON.stringify({ name: 'Bad', steps: [{ action: 'navigate', url: 'a.html' }, step] }));
  await write({ action: 'assert', target: { text: 'x' }, reload: 500 });
  await assert.rejects(loadScenario(file), /reload must be an integer from 1000/);
  await write({ action: 'assert', target: { text: 'x' }, reload: 20000 });
  await assert.rejects(loadScenario(file), /reload must be shorter than the step timeout/);
  await write({ action: 'click', target: { text: 'x' }, reload: 2000 });
  await assert.rejects(loadScenario(file), /unexpected field reload/);
  await write({ action: 'reload', target: { text: 'x' } });
  await assert.rejects(loadScenario(file), /unexpected field target/);
  await write({ action: 'waitFor', target: { text: 'x' }, reload: 2000, timeout: 30000 });
  const spec = await loadScenario(file);
  assert.equal(spec.steps[1].reload, 2000);
});
