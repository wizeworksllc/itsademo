import { createHash, randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { systemStore } from './secrets.js';

const hash = value => createHash('sha256').update(value).digest('hex');
const clean = value => value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ');

async function confirm(prompt, timeout) {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await terminal.question(prompt, { signal: AbortSignal.timeout(timeout) });
    return answer.trim().toLowerCase() === 'yes';
  } finally { terminal.close(); }
}

// Each local preview has its own credential. No browser session, auth secret
// or database configuration is required by this command.
export async function deviceCommand(action, name, {
  origin = process.env.ITSADEMO_PREVIEW_ORIGIN ?? 'http://127.0.0.1:4175',
  store, log = console.log, approve = confirm,
} = {}) {
  if (!/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(origin) || URL.parse(origin)?.origin !== origin) {
    throw new Error('Device pairing currently requires the local ItsaDemo preview on 127.0.0.1.');
  }
  const key = 'preview-' + hash(origin).slice(0, 24);
  store ??= await systemStore(process.platform, 'ItsaDemoDevice');
  if (!store) throw new Error('Enable the operating system credential store to pair a computer.');
  const saved = await store.get(key);
  async function call(path, body = {}, token) {
    const response = await fetch(origin + '/v1/pair/' + path, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(6000),
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: JSON.stringify(body),
    }).catch(() => { throw new Error('Could not reach the preview at ' + origin + '. Check that it is running.'); });
    if (response.status === 403) return false;
    if (!response.ok) throw new Error(response.status === 429 ? 'Wait a minute before trying again.' :
      response.status === 400 ? 'Use a short computer name with letters, numbers, spaces, dots, underscores or dashes.' :
      'Device request failed. Check the preview and try again.');
    return response.json();
  }
  if (action === 'pair') {
    if (saved) throw new Error('This preview already has a pairing. Check itsademo device status or run itsademo device unpair first.');
    const { code, poll, expiresIn } = await call('start', { name });
    const deadline = Date.now() + expiresIn;
    log('Open ' + origin + ' and choose Devices in your workspace.');
    log('Enter ' + code + ' within five minutes. Only enter this code on your own preview.');
    let link;
    while (Date.now() < deadline) {
      await sleep(1500);
      link = await call('poll', {}, poll);
      if (link !== null) break;
    }
    if (!link || Date.now() >= deadline) throw new Error('Pairing declined or expired. Start again to get a new code.');
    log('Pair ' + name + ' with “' + clean(link.name) + '” (' + link.workspace.slice(0, 8) + ')?');
    log('While the runner is on, this workspace can record the Forma sample in a fresh browser and receive its MP4 and report.');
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
  if (action === 'unpair') {
    await call('unpair', {}, token);
    if (!await store.delete(key)) throw new Error('Could not remove the saved pairing from the credential store.');
    return log('Pairing removed.');
  }
  const agent = await call('status', {}, token);
  if (!agent || agent.workspace !== workspace || agent.id !== id) {
    throw new Error('Pairing inactive or revoked. Run itsademo device unpair to clear the local credential.');
  }
  log('Paired as ' + agent.name + ' in workspace ' + workspace.slice(0, 8) + '.');
  if (action === 'status') return;
  const { listen } = await import('../platform/runner.mjs');
  const stop = new AbortController();
  const abort = () => stop.abort();
  process.once('SIGINT', abort);
  process.once('SIGTERM', abort);
  try {
    log('Listening for Forma recordings. Press Ctrl+C to stop.');
    await listen({ origin, token, agent: { id, workspace, target: 'device' }, log }, stop.signal);
  } finally {
    process.off('SIGINT', abort);
    process.off('SIGTERM', abort);
  }
}
