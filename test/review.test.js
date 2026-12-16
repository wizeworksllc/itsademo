import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { copyFile, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { stringify } from 'yaml';
import { loadScenario } from '../src/scenario.js';
import { builtInProfiles, loadProfile } from '../src/review.js';
import { record } from '../src/run.js';
import { hashFile, scrub } from '../src/evidence.js';

const exec = promisify(execFile);
const cli = (...args) => exec(process.execPath, [resolve('bin/itsademo.js'), ...args], { timeout: 60000 });

async function workspace(t) {
  const dir = await mkdtemp(join(tmpdir(), 'itsademo review '));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const name of ['popup-test.html', 'review-profile.yaml']) await copyFile(join('examples', name), join(dir, name));
  return dir;
}

const caption = text => ({ action: 'caption', text, duration: 500, wait: false });
const base = () => ({
  name: 'Review',
  review: { profile: 'review-profile.yaml', permissions: ['a.read', 'a.write'], consent: 'separate' },
  scenes: [
    { name: 'Read', shows: ['a.read'], steps: [
      { action: 'navigate', url: 'popup-test.html' }, caption('a.read · List accounts'),
      { action: 'assert', target: { text: 'Connected accounts' } }] },
    { name: 'Write', shows: ['a.write'], steps: [caption('a.write · Connect'),
      { action: 'assert', target: { role: 'button', name: 'Connect account' } }] },
  ],
});

test('every built-in profile loads and names its official sources', async () => {
  const names = await builtInProfiles();
  assert.deepEqual(names, ['google', 'linkedin', 'meta', 'tiktok']);
  for (const name of names) {
    const profile = await loadProfile(name, 'unused.yaml');
    assert.ok(profile.docs.length >= 2 && profile.docs.every(url => url.startsWith('https://')), name);
    assert.match(profile.checked, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(profile.record.window, true, name + ' needs the real address bar');
    assert.equal(profile.settings.zoom, false, name + ' keeps the full frame');
    assert.ok(profile.checklist.length, name);
  }
  assert.equal((await loadProfile('meta', 'x')).settings.voice, false, 'Meta reviewers ignore audio');
  assert.equal((await loadProfile('tiktok', 'x')).record.maxMegabytes, 50);
});

test('profiles set review defaults and report every problem at once', async t => {
  const dir = await workspace(t);
  const file = join(dir, 'review.yaml');
  await writeFile(file, stringify(base()));
  const spec = await loadScenario(file);
  assert.equal(spec.zoom, false, 'the profile supplies the default');
  assert.equal(spec.embedded, false);
  assert.equal(spec.review.failures, 0);
  assert.deepEqual(spec.review.coverage, { 'a.read': ['Read'], 'a.write': ['Write'] });
  assert.match((await cli('validate', file)).stdout, /✓ a\.read: shown in Read\n.*✓ a\.write: shown in Write/s);
  await assert.rejects(loadScenario(file, { zoom: true }), /1 problem\n  ✗ zoom off \(this run has zoom on\)/);

  const broken = base();
  broken.review.permissions.push('a.delete');
  broken.scenes[0].steps[1] = caption('List accounts');
  broken.scenes[1].steps.pop();
  broken.scenes[1].shows = ['a.write', 'a.wirte'];
  broken.zoom = true;
  await writeFile(file, stringify(broken));
  await assert.rejects(loadScenario(file), err => {
    for (const line of ['zoom off (this run has zoom on)', 'Write shows a.wirte, which is not in review.permissions',
      'a.read: no caption names it', 'a.write: no assert proves the result', 'a.delete: no scene shows it']) {
      assert.ok(err.message.includes('✗ ' + line), line);
    }
    return /5 problems/.test(err.message);
  });

  const scripted = base();
  delete scripted.review.consent;
  await writeFile(file, stringify(scripted));
  await assert.rejects(loadScenario(file), /Consent: add a privateSignIn or manual step/);

  for (const [change, error] of [
    [s => { s.review.profile = 'googel'; }, /Built-in profiles: google, linkedin, meta, tiktok/],
    [s => { s.review.permissions = ['a.read', 'a.read']; }, /twice/],
    [s => { s.review.consent = 'later'; }, /scripted or separate/],
    [s => { s.review.extra = true; }, /unexpected field extra/],
    [s => { delete s.review; }, /shows requires a review block/],
    [s => { s.scenes[0].shows = []; }, /nonempty list/],
  ]) {
    const value = base();
    change(value);
    await writeFile(file, stringify(value));
    await assert.rejects(loadScenario(file), error);
  }
});

test('a provider profile refuses to record without the address bar', async t => {
  const dir = await workspace(t);
  const file = join(dir, 'google.yaml');
  const value = base();
  value.review.profile = 'google';
  await writeFile(file, stringify(value));
  const spec = await loadScenario(file);
  assert.match((await cli('validate', file)).stdout, /• Record with --window.*\n[\s\S]*Source: https:\/\/developers\.google\.com/);
  await assert.rejects(record(spec, join(dir, 'google.mp4')), /need --window/);
  assert.equal((await readdir(dir)).some(name => name.endsWith('.json') || name.endsWith('.mp4')), false);
});

test('a complete take writes evidence that matches the movie and keeps private text out', async t => {
  const dir = await workspace(t);
  const file = join(dir, 'review.yaml'), output = join(dir, 'review.mp4');
  const value = base();
  value.scenes[1].steps.splice(1, 0, { action: 'highlight', target: { text: 'Connect account' }, duration: 300 });
  value.highlights = false;
  await writeFile(file, stringify(value));
  const { stdout } = await cli('record', file, '-o', output);
  assert.match(stdout, /review\.run\.json/);
  assert.match(stdout, /Review · Local review fixture/);
  const text = await readFile(join(dir, 'review.run.json'), 'utf8');
  const evidence = JSON.parse(text);
  assert.equal(evidence.status, 'complete');
  assert.equal(evidence.kind, 'run');
  assert.equal(evidence.scenario.sha256, await hashFile(file));
  assert.equal(evidence.output.sha256, await hashFile(output));
  assert.equal(evidence.output.file, 'review.mp4');
  assert.ok(evidence.output.seconds > 0);
  assert.deepEqual(evidence.steps.map(step => step.status), ['done', 'done', 'done', 'done', 'skipped', 'done']);
  assert.deepEqual(evidence.review.coverage, { 'a.read': ['Read'], 'a.write': ['Write'] });
  assert.ok(evidence.review.operatorChecks.some(item => /separate supervised take/.test(item)));
  assert.doesNotMatch(text, /popup-test\.html|Connected accounts|List accounts/, 'no URLs, targets or caption text');
  await assert.rejects(cli('record', file, '-o', output), /Output already exists/);
  await rm(output);
  await assert.rejects(cli('record', file, '-o', output), /Run evidence already exists/);
});

test('scrub keeps only the origin of every URL', () => {
  assert.equal(scrub('Navigation to https://app.example.com/app/1234/create?token=x failed'),
    'Navigation to https://app.example.com failed');
  assert.equal(scrub('at "http://127.0.0.1:4100/a#b"'), 'at "http://127.0.0.1:4100"');
});

test('every RocketEase review scenario passes its review profile', async () => {
  const { readdir } = await import('node:fs/promises');
  const { loadScenario } = await import('../src/scenario.js');
  const files = (await readdir('review/scenarios')).filter(name => name.endsWith('.yaml'));
  assert.ok(files.length >= 6);
  for (const name of files) {
    const spec = await loadScenario('review/scenarios/' + name);
    assert.ok(spec.review, name + ' has a review block');
    assert.equal(spec.review.failures, 0, name);
    assert.ok(!spec.steps.some(step => 'occurrence' in step), name + ' picks duplicate names by stable value');
  }
});
