import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { supervise } from '../src/supervise.js';

// Start paused in the workspace used for the pilot. Only the operator
// chooses the provider and decides whether to authorize anything.
export async function startReview(network) {
  if (!['linkedin', 'tiktok', 'google', 'threads', 'meta'].includes(network)) throw Error('Choose linkedin, tiktok, google, threads or meta.');
  // All three passes start from the same workspace. Google has no draft
  // until a channel is connected, so use the existing WizeLens post URL.
  const seed = ['google', 'threads'].includes(network) ? 'meta' : network;
  const file = 'recordings/review/qa/' + seed + '-draft.txt';
  const target = new URL(await readFile(file, 'utf8'));
  if (target.origin !== 'https://app.rocketease.com' || !/^\/app\/[a-f0-9-]+\/create$/.test(target.pathname)) {
    throw Error('Expected the original WizeLens workspace.');
  }
  const accounts = new URL('accounts', target);
  const output = resolve('recordings/review/parts/' + network + '-supervised-' + Date.now() + '.mp4');
  await supervise(accounts.href, output);
}
