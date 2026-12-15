import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

// Never point a recorder at a personal Chrome data directory. Each HTTPS
// origin gets an independent Chrome profile owned and managed by Chrome.
export function profilePath(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('A dedicated profile requires an HTTPS site without embedded credentials.');
  }
  const key = createHash('sha256').update(url.origin).digest('hex').slice(0, 24);
  return join(homedir(), '.itsademo', 'profiles', key);
}

export async function openChrome(value, flags = []) {
  const path = profilePath(value);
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

export async function login(value) {
  console.log('Opening Chrome for ' + new URL(value).origin + '. No automation or capture.');
  console.log('Sign in to the website, then close this dedicated Chrome window.');
  const child = await openChrome(value);
  const [code] = await once(child, 'close');
  if (code !== 0) throw new Error('Chrome exited with code ' + code);
  console.log('Chrome exited. Use record --profile with a scenario for this site.');
}
