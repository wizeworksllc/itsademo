import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

// Never point a recorder at a personal Chrome data directory. Each HTTPS
// origin gets an independent Chrome profile owned and managed by Chrome.
// An actor, such as a test customer, gets its own profile for the same site.
export const actorName = /^[a-z][a-z0-9-]{0,31}$/;

export function profilePath(value, actor) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('A dedicated profile requires an HTTPS site without embedded credentials.');
  }
  if (actor !== undefined && !actorName.test(actor)) throw new Error('An actor name uses a-z, 0-9 and -, and starts with a letter.');
  const key = createHash('sha256').update(actor === undefined ? url.origin : url.origin + '\nactor:' + actor).digest('hex').slice(0, 24);
  return join(homedir(), '.itsademo', 'profiles', key);
}

export async function openChrome(value, flags = [], actor) {
  const path = profilePath(value, actor);
  const candidates = [
    process.env.ITSADEMO_CHROME,
    ...[process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA]
      .filter(Boolean).map(root => join(root, 'Google', 'Chrome', 'Application', 'chrome.exe')),
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
  ];
  const chrome = candidates.find(file => file && existsSync(file));
  if (!chrome) throw new Error('Set ITSADEMO_CHROME to the Chrome executable.');
  await mkdir(path, { recursive: true, mode: 0o700 });
  return spawn(chrome, ['--user-data-dir=' + path, '--no-first-run', '--no-default-browser-check', ...flags, value],
    { stdio: 'ignore' });
}

export async function login(value, actor) {
  const who = actor === undefined ? '' : ' as actor ' + actor;
  console.log('Opening Chrome for ' + new URL(value).origin + who + '. No automation or capture.');
  console.log('Sign in to the website' + (actor === undefined ? '' : ' with the account this actor uses') + ', then close this dedicated Chrome window.');
  const child = await openChrome(value, [], actor);
  const [code] = await once(child, 'close');
  if (code !== 0) throw new Error('Chrome exited with code ' + code);
  console.log(actor === undefined ? 'Chrome exited. Use record --profile with a scenario for this site.'
    : 'Chrome exited. Scenarios can now use actor ' + actor + ' with profile ' + new URL(value).origin + '.');
}
