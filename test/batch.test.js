import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { stringify } from 'yaml';
import { liveOrigins, loadBatch, runBatch } from '../src/batch.js';
import { loadScenario } from '../src/scenario.js';

const exec = promisify(execFile);
const cli = (...args) => exec(process.execPath, [resolve('bin/itsademo.js'), ...args], { timeout: 90000 });

async function workspace(t) {
  const dir = await mkdtemp(join(tmpdir(), 'itsademo batch '));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, 'main.html'), '<h1>Start</h1>');
  const scenario = (name, text) => writeFile(join(dir, name + '.yaml'), stringify({ name, viewport: { width: 320, height: 240 },
    timeout: 1000, steps: [{ action: 'navigate', url: 'main.html' }, { action: 'assert', target: { text } }] }));
  await scenario('good', 'Start');
  await scenario('bad', 'Never shown');
  await scenario('also', 'Start');
  return dir;
}

const batchFile = async (dir, data) => {
  const file = join(dir, 'batch.yaml');
  await writeFile(file, stringify({ name: 'Test batch', out: 'out', ...data }));
  return file;
};

test('a batch continues past a failure, reports each run and keeps every output', async t => {
  const dir = await workspace(t);
  const file = await batchFile(dir, { onFailure: 'continue', runs: [
    { scenario: 'good.yaml', out: '01.mp4' }, { scenario: 'bad.yaml' }, { scenario: 'also.yaml', out: 'nested/03.mp4' }] });
  assert.match((await cli('validate', file)).stdout, /Valid batch · Test batch · 3 runs[\s\S]*bad\.mp4[\s\S]*Local fixtures only/);
  const err = await cli('batch', file).then(() => null, e => e);
  assert.equal(err?.code, 1, 'a failed run makes the batch exit 1');
  assert.match(err.stdout, /Run 2\/3  ·  bad\n\s+Scene 01  bad\n\s+Failed · bad \/ step 2 \(assert\)/);
  assert.match(err.stdout, /2 complete · 0 partial · 1 failed · 0 not run/);
  const report = JSON.parse(await readFile(join(dir, 'out', 'batch.batch.json'), 'utf8'));
  assert.equal(report.kind, 'batch');
  assert.deepEqual(report.runs.map(run => run.status), ['complete', 'failed', 'complete']);
  assert.deepEqual(report.counts, { complete: 2, partial: 0, failed: 1, 'not-run': 0 });
  assert.equal(report.runs[0].evidence, '01.run.json');
  assert.match(report.runs[1].evidence, /^bad\.failed-.*\.run\.json$/);
  const files = await readdir(join(dir, 'out'), { recursive: true });
  for (const name of ['01.mp4', '01.run.json', join('nested', '03.mp4'), join('nested', '03.run.json')]) {
    assert.ok(files.includes(name), name);
  }
  assert.ok(!files.includes('bad.mp4'));
  await assert.rejects(cli('batch', file), /Output already exists|Batch report already exists/);
});

test('a batch stops at the first failure by default', async t => {
  const dir = await workspace(t);
  const file = await batchFile(dir, { runs: [{ scenario: 'bad.yaml' }, { scenario: 'good.yaml' }] });
  const report = await runBatch(await loadBatch(file), { log: () => {} });
  assert.deepEqual(report.runs.map(run => run.status), ['failed', 'not-run']);
  assert.deepEqual(await readdir(join(dir, 'out')).then(names => names.filter(n => n.endsWith('.mp4'))), []);
});

test('every run is checked before a browser opens', async t => {
  const dir = await workspace(t);
  await writeFile(join(dir, 'typo.yaml'), 'name: Typo\nsteps: [{action: navigate, url: main.html, tagret: 1}]');
  await writeFile(join(dir, 'manual.yaml'), 'name: Manual\nsteps: [{action: navigate, url: main.html}, {action: manual, message: Sign in}]');
  await writeFile(join(dir, 'out-exists.mp4'), 'keep');
  for (const [runs, errors] of [
    [[{ scenario: 'good.yaml', out: 'same.mp4' }, { scenario: 'also.yaml', out: 'SAME.mp4' }], [/another run already writes/]],
    [[{ scenario: 'good.yaml', out: '../escape.mp4' }], [/must stay inside/]],
    [[{ scenario: 'good.yaml', out: 'clip.mov' }], [/end in \.mp4/]],
    [[{ scenario: 'missing.yaml' }], [/ENOENT/]],
    [[{ scenario: 'typo.yaml' }, { scenario: 'manual.yaml' }], [/run 1 \(typo\.yaml\).*unexpected field tagret/, /run 2 \(manual\.yaml\).*require --headed/]],
    [[{ scenario: 'good.yaml', zoom: 'yes' }], [/zoom must be boolean/]],
    [[{ scenario: 'good.yaml', speed: 2 }], [/unexpected field speed/]],
  ]) {
    const file = await batchFile(dir, { runs });
    await assert.rejects(loadBatch(file), err => errors.every(re => re.test(err.message)) && /Nothing was recorded/.test(err.message));
  }
  await assert.rejects(loadBatch(await batchFile(dir, { out: '.', runs: [{ scenario: 'good.yaml', out: 'out-exists.mp4' }] })),
    /Output already exists/);
  await assert.rejects(loadBatch(await batchFile(dir, { runs: [], onFailure: 'retry' })), /onFailure/);
  assert.equal(await readFile(join(dir, 'out-exists.mp4'), 'utf8'), 'keep');
  assert.equal((await readdir(dir)).includes('out'), false, 'no output folder before a valid run');
});

test('a batch that reaches a live site needs --live', async t => {
  const dir = await workspace(t);
  await writeFile(join(dir, 'live.yaml'), stringify({ name: 'Live', steps: [{ action: 'navigate', url: 'https://app.example.com/a/b?x=1' }] }));
  const file = await batchFile(dir, { runs: [{ scenario: 'good.yaml' }, { scenario: 'live.yaml' }] });
  const batch = await loadBatch(file);
  assert.deepEqual(batch.live, ['https://app.example.com']);
  assert.match((await cli('validate', file)).stdout, /Live sites: https:\/\/app\.example\.com · recording needs --live/);
  await assert.rejects(cli('batch', file), /opens live sites: https:\/\/app\.example\.com[\s\S]*--live/);
  assert.equal((await readdir(dir)).includes('out'), false, 'nothing ran');
  await assert.rejects(cli('record', join(dir, 'good.yaml'), '--live'), /--live requires batch/);
  await assert.rejects(cli('batch', file, '--zoom'), /Put recording settings in the batch file/);
  const local = await loadScenario(join(dir, 'good.yaml'));
  assert.deepEqual(liveOrigins(local), []);
  assert.deepEqual(liveOrigins({ steps: [{ url: 'http://localhost:3000/' }, { url: 'https://site.test/' },
    { origin: 'https://www.facebook.com' }] }), ['https://www.facebook.com']);
});
