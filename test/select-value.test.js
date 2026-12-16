import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { loadScenario } from '../src/scenario.js';

const exec = promisify(execFile);
const cli = (...args) => exec(process.execPath, [resolve('bin/itsademo.js'), ...args], { timeout: 60000 });

// Three channels share one name, like the RocketEase Analytics filter.
// Their order changes; their IDs do not.
const page = `<!doctype html><select aria-label="Channel"><option value="">All</option>
  <option value="fb-1">WizeWorks</option><option value="li-2">WizeWorks</option><option value="tt-3">WizeWorks</option>
  <option value="th-4">wizeworks</option></select><p id="out"></p>
  <script>document.querySelector('select').onchange = e => { out.textContent = 'Picked ' + e.target.value; };</script>`;

test('select picks one of several same-named options by its stable value', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'itsademo select '));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, 'index.html'), page);
  const input = join(dir, 'pick.json');
  await writeFile(input, JSON.stringify({ name: 'Pick', timeout: 3000, viewport: { width: 640, height: 360 }, steps: [
    { action: 'navigate', url: 'index.html' },
    { action: 'select', target: { label: 'Channel' }, label: 'WizeWorks', value: 'tt-3' },
    { action: 'assert', target: { text: 'Picked tt-3' } },
    { action: 'select', target: { label: 'Channel' }, label: 'WizeWorks', value: 'li-2', showMenu: false },
    { action: 'assert', target: { text: 'Picked li-2' } },
  ] }));
  await cli('record', input, '-o', join(dir, 'pick.mp4'));
  // The value must belong to an option with the expected label.
  await writeFile(input, JSON.stringify({ name: 'Wrong', timeout: 3000, viewport: { width: 640, height: 360 }, steps: [
    { action: 'navigate', url: 'index.html' },
    { action: 'select', target: { label: 'Channel' }, label: 'WizeWorks', value: 'th-4' },
  ] }));
  await assert.rejects(cli('record', input, '-o', join(dir, 'wrong.mp4')), /different label/);
  await writeFile(input, JSON.stringify({ name: 'Wrong', steps: [
    { action: 'navigate', url: 'index.html' },
    { action: 'select', target: { label: 'Channel' }, label: 'WizeWorks', value: 'gone', showMenu: false },
  ] }));
  await assert.rejects(cli('record', input, '-o', join(dir, 'gone.mp4')), /No option has this label and value/);
  await writeFile(input, JSON.stringify({ name: 'Both', steps: [
    { action: 'navigate', url: 'index.html' },
    { action: 'select', target: { label: 'Channel' }, label: 'WizeWorks', value: 'tt-3', occurrence: 3 },
  ] }));
  await assert.rejects(loadScenario(input), /use value or occurrence, not both/);
});
