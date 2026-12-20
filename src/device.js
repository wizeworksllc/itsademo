import { createHash, randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { systemStore } from './secrets.js';
import { stat } from 'node:fs/promises';
import { profilePath } from './profile.js';
import { toScenario } from '../web/public/model.mjs';
import { deviceNameHint } from '../platform/recorder-status.mjs';

const hash = value => createHash('sha256').update(value).digest('hex');
const clean = value => value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ');

async function question(prompt, timeout, signal) {
  const closed = new AbortController();
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  terminal.once('close', () => closed.abort());
  terminal.once('SIGINT', () => {
    closed.abort();
    if (signal) process.emit('SIGINT');
  });
  try {
    const deadline = AbortSignal.any([closed.signal, AbortSignal.timeout(timeout), ...(signal ? [signal] : [])]);
    return (await terminal.question(prompt, { signal: deadline })).trim();
  } catch (error) {
    if (error.name === 'AbortError') return '';
    throw error;
  } finally {
    terminal.close();
    process.stdin.unref?.();
  }
}

async function confirm(prompt, timeout) {
  return (await question(prompt, timeout)).toLowerCase() === 'yes';
}

export async function approveRecording(job, signal) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    console.log('Custom recordings require an interactive terminal. Start itsademo device run in a terminal.');
    return false;
  }
  const script = toScenario(job.draft);
  const site = new URL(script.scenes[0].steps[0].url).origin;
  if (job.profile && !await stat(profilePath(site)).then(s => s.isDirectory(), () => false)) {
    console.log('No dedicated profile for ' + site + '. Sign in separately with itsademo login ' + site + ' or choose a fresh browser.');
    return false;
  }
  // Keep typed values, private links and selector contents out of terminal logs.
  console.log('\nRecording request ' + job.id.slice(0, 8) + ' · Workspace ' + job.workspace.slice(0, 8));
  console.log('Project ' + JSON.stringify(clean(script.name)) + ' · Revision ' + job.revision.slice(0, 12));
  for (const [index, scene] of script.scenes.entries()) {
    console.log('Scene ' + (index + 1) + '  ' + scene.steps.map(step => step.action).join(' → '));
  }
  console.log('Check the steps in Workspace before approving. Clicks and inputs can change live data.');
  console.log('Site  ' + site);
  console.log('Browser  ' + (job.profile ? 'Dedicated ItsaDemo Chrome profile with saved sign-in' : 'Fresh session'));
  console.log('Files  ' + (job.storage === 'local' ? 'Only on this computer. Share job status with the workspace.' :
    'Upload the MP4 and report to the workspace. Anything visible may be recorded.'));
  const code = randomBytes(3).toString('hex');
  const answer = await question('Type record ' + code + ' within two minutes, or press Enter to decline. ', 120000, signal);
  return answer === 'record ' + code;
}

const studio = 'https://studio.itsademo.app';
// Exact origins only. Keep existing local credentials scoped to their original port.
export async function deviceCommand(action, name, {
  origin = process.env.ITSADEMO_PREVIEW_ORIGIN ?? studio,
  store, log = console.log, approve = confirm,
} = {}) {
  if (origin !== studio && (!/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(origin) || URL.parse(origin)?.origin !== origin)) {
    throw new Error('Use https://studio.itsademo.app or a local preview at http://127.0.0.1:PORT.');
  }
  const key = (origin === studio ? 'studio-' : 'preview-') + hash(origin).slice(0, 24);
  store ??= await systemStore(process.platform, 'ItsaDemoDevice');
  if (!store) throw new Error('Enable the operating system credential store to pair a computer.');
  const saved = await store.get(key);
  async function call(path, body = {}, token) {
    const response = await fetch(origin + '/v1/pair/' + path, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(6000),
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: JSON.stringify(body),
    }).catch(() => { throw new Error('Could not reach Workspace at ' + origin + '. Check your connection.'); });
    if (response.status === 403) return false;
    if (!response.ok) throw new Error(response.status === 409 ? 'The browser is busy or offline, or the scenario changed. Run itsademo browser list again.' :
      response.status === 429 ? 'Wait a minute before trying again.' :
      response.status === 400 && path === 'start' ? deviceNameHint :
      'Device request failed. Check Workspace and try again.');
    return response.json();
  }
  if (action === 'pair') {
    if (saved) throw new Error('Already paired at ' + origin + '. Check itsademo device status or run itsademo device unpair first.');
    const { code, poll, expiresIn } = await call('start', { name });
    const deadline = Date.now() + expiresIn;
    log('Open ' + origin + '/workspace and choose Devices. To send recording requests, allow browser requests when pairing.');
    log('Enter ' + code + ' within five minutes. Only enter this code at ' + origin + '.');
    let link;
    while (Date.now() < deadline) {
      await sleep(1500);
      link = await call('poll', {}, poll);
      if (link !== null) break;
    }
    if (!link || Date.now() >= deadline) throw new Error('Pairing declined or expired. Start again to get a new code.');
    log('Pair ' + name + ' with “' + clean(link.name) + '” (' + link.workspace.slice(0, 8) + ')?');
    if (link.dispatch) log('This CLI can list your browser and scenario names and request recordings. You approve each recording in the browser.');
    log('This workspace can record Forma automatically. Custom recordings require approval in this terminal for every take.');
    if (!await approve('Type yes to pair this computer. ', Math.max(1, deadline - Date.now()))) {
      return log('Pairing cancelled.');
    }
    const token = randomBytes(32).toString('hex');
    const record = JSON.stringify({ token, id: link.id, workspace: link.workspace });
    // Verify persistence before enabling the grant. A lost activation response
    // can be reconciled by status or unpair with this same credential.
    await store.set(key, record);
    if (await store.get(key) !== record) throw new Error('The operating system could not save the pairing.');
    if (!await call('activate', { workspace: link.workspace, hash: hash(token) }, poll)) {
      await store.delete(key);
      throw new Error('Pairing expired. Start again.');
    }
    return log('Paired. Run itsademo device run when you want to accept recordings.');
  }
  if (!saved) {
    if (action === 'status') return log('This computer is not paired.');
    throw new Error('Pair this computer first with itsademo device pair "My computer".');
  }
  const { token, id, workspace } = JSON.parse(saved);
  if (action === 'browsers' || action === 'request') {
    const result = await call(action, { ...name, workspace }, token);
    if (!result) throw new Error('Browser requests are unavailable. Pair again with permission to request browser recordings in Workspace → Devices.');
    if (action === 'request') {
      return log('Request sent. Review it in the selected browser within ten minutes. Recording starts only after approval.');
    }
    log('Paired browsers');
    for (const b of result.browsers) log('  ' + b.id + '  ' + clean(b.name) + '  (' + (!b.online ? 'offline' : b.busy ? 'busy' : 'available') + ')');
    if (!result.browsers.length) log('  Open Workspace → Devices → Pair this browser in Chrome or Edge.');
    log('Saved website scenarios');
    for (const s of result.scenarios) log('  ' + s.id + '@' + s.version + '  ' + clean(s.name));
    if (!result.scenarios.length) log('  Save or import a website scenario in Workspace first.');
    return log('itsademo browser request <browser-id> <scenario-id>@<version>');
  }
  if (action === 'unpair') {
    await call('unpair', {}, token);
    if (!await store.delete(key)) throw new Error('Could not remove the saved pairing from the credential store.');
    return log('Pairing removed.');
  }
  const agent = await call('status', {}, token);
  if (!agent || agent.workspace !== workspace || agent.id !== id) {
    throw new Error('Pairing inactive or revoked. Run itsademo device unpair to clear the local credential.');
  }
  log('Paired as ' + clean(agent.name) + ' in workspace ' + workspace.slice(0, 8) + ' at ' + origin + '.');
  if (action === 'status') return;
  const { listen } = await import('../platform/runner.mjs');
  const stop = new AbortController();
  const abort = () => stop.abort();
  process.once('SIGINT', abort);
  process.once('SIGTERM', abort);
  try {
    log('Listening for recordings. Custom projects require your approval here. Press Ctrl+C to stop.');
    await listen({ origin, token, agent: { id, workspace, target: 'device' }, log, approveTake: approveRecording }, stop.signal);
  } finally {
    process.off('SIGINT', abort);
    process.off('SIGTERM', abort);
  }
}
