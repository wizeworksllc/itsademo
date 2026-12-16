import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { compileController, controllerEvent } from '../src/supervise.js';

const windows = process.platform === 'win32';
const W = 'Chrome_WidgetWin_1';
// handle pid class visible minimized width height
const big = (h, w = 1920, ht = 1080, pid = 7) => `window ${h} ${pid} ${W} 1 0 ${w} ${ht}`;

test('the supervised window choice is stable and ignores widgets and other apps', { skip: !windows && 'Windows only' }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'itsademo choice '));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const exe = await compileController(dir);
  const choose = lines => new Promise((resolve, reject) => {
    const child = spawn(exe, ['--choose'], { windowsHide: true });
    let out = '', err = '';
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { err += d; });
    child.on('close', code => code === 0 ? resolve(Number(out.trim())) : reject(new Error(err)));
    child.stdin.end(['pid 7', ...lines].join('\n') + '\n');
  });
  // A focused consent popup of the same Chrome is followed.
  assert.equal(await choose(['active 20', 'current 10', big(10), big(20, 600, 700)]), 20);
  // A focused tooltip is too small: keep the current window.
  assert.equal(await choose(['active 30', 'current 10', big(10), big(30, 200, 40)]), 10);
  // Another program in focus never becomes the target.
  assert.equal(await choose(['active 40', 'current 10', big(10), big(40, 1920, 1080, 99)]), 10);
  // Other window classes and minimized or hidden windows are ignored.
  assert.equal(await choose(['active 50', 'current 0', `window 50 7 Intermediate_D3D 1 0 1920 1080`,
    `window 51 7 ${W} 1 1 1920 1080`, `window 52 7 ${W} 0 0 1920 1080`, big(53, 800, 600)]), 53);
  // The popup closes: return to the window used before it, not a random one.
  assert.equal(await choose(['active 0', 'current 20', 'history 11 10', big(10), big(11), big(12, 2560, 1440)]), 10);
  // No history: the largest window wins; the lowest handle breaks a tie.
  assert.equal(await choose(['active 0', 'current 0', big(14, 800, 600), big(13), big(12)]), 12);
  // Nothing eligible: no target, so the controller pauses.
  assert.equal(await choose(['active 0', 'current 10', big(10, 100, 100)]), 0);
});

test('controller lines become supervised evidence events without private text', () => {
  assert.deepEqual(controllerEvent('Recording started.', 1.23456), { at: 1.235, event: 'record' });
  assert.deepEqual(controllerEvent('Capture paused at 01:05. Chrome lost focus. Return to a safe screen and click Record to resume.', 70),
    { at: 70, event: 'pause', recorded: 65, reason: 'Chrome lost focus. Return to a safe screen and click Record to resume.' });
  assert.deepEqual(controllerEvent('Window changed: 600x700', 3), { at: 3, event: 'window', width: 600, height: 700 });
  assert.deepEqual(controllerEvent('Waiting for Chrome focus.', 0), { at: 0, event: 'waiting' });
  assert.deepEqual(controllerEvent('Odd https://app.example.test/app/123/secret?x=1', 2), { at: 2, event: 'note', text: 'Odd https://app.example.test' });
  assert.equal(controllerEvent('   ', 2), null);
});

test('the supervised panel pauses safely and never resumes by itself', { skip: !windows && 'Windows only' }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'itsademo session '));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const exe = await compileController(dir);
  const run = lines => new Promise((resolve, reject) => {
    const child = spawn(exe, ['--session'], { windowsHide: true });
    let out = '', err = '';
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { err += d; });
    child.on('close', code => code === 0 ? resolve(out.trim().split(/\r?\n/)) : reject(new Error(err)));
    child.stdin.end(lines.join('\n') + '\n');
  });
  const ticks = await run([
    'toggle target=gone',                    // 1 no Chrome window yet
    'toggle',                                // 2 start
    'tick active=other',                     // 3 Chrome never had focus yet: keep recording
    'tick', 'frame',                         // 4 Chrome focused
    'tick active=panel', 'tick active=none', // 6, 7 the panel or no window: keep recording
    'tick active=other',                     // 8 focus left Chrome: privacy pause
    'tick', 'tick', 'tick',                  // 9-11 Chrome is back: still paused
    'toggle',                                // 12 only the operator resumes
    'tick size=200x100',                     // 13 minimized or tiny: pause
    'tick',                                  // 14 still paused
    'toggle', 'tick target=gone',            // 15, 16 window gone: pause
    'toggle', 'toggle',                      // 17, 18 operator stops
    'toggle', 'tick minutes=10',             // 19, 20 time limit locks the take
    'toggle', 'tick',                        // 21, 22 no way to resume
    'tick exited',                           // 23 Chrome closed with frames: keep the panel to save
  ]);
  const results = ticks.map(line => line.split(' | ')[0]);
  assert.deepEqual(results, [
    'waiting paused', 'record recording', 'frame recording', 'frame recording', 'ok recording',
    'frame recording', 'frame recording', 'pause paused', 'idle paused', 'idle paused', 'idle paused',
    'record recording', 'pause paused', 'idle paused', 'record recording', 'pause paused',
    'record recording', 'pause paused', 'record recording', 'pause paused', 'idle paused', 'idle paused',
    'stop paused',
  ]);
  assert.match(ticks[7], /Chrome lost focus/);
  assert.match(ticks[12], /Restore Chrome/);
  assert.match(ticks[15], /Focus Chrome/);
  assert.match(ticks[19], /Time limit reached/);
  assert.match(ticks[22], /Save or discard/);
  // Chrome closed before any frame: the panel closes itself.
  assert.deepEqual((await run(['toggle', 'tick exited', 'toggle'])).map(l => l.split(' | ')[0]),
    ['record recording', 'close paused', 'idle paused']);
});
