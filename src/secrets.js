// Passwords a script types into the app, such as an identity check.
// Before a run, ItsaDemo asks for each one on a small page in the browser,
// so it works the same on Windows, macOS and Linux. It types the value into
// the app's password box at the right step, and never writes it to the
// script, evidence, captions, logs, files or video.
//
// "Remember on this computer" uses the system's own store: Credential
// Manager on Windows, Keychain on macOS, the Secret Service on Linux. When
// a system has none, the value is used for that run only. ItsaDemo keeps a
// list of remembered names (never values) in ~/.itsademo/secrets.json.
// Developers can set ITSADEMO_SECRET_<NAME> for unattended runs.
import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const secretKey = /^[a-z][a-z0-9-]{1,63}$/;

export const envName = key => 'ITSADEMO_SECRET_' + key.toUpperCase().replaceAll('-', '_');
export const label = key => key.replaceAll('-', ' ').replace(/^./, c => c.toUpperCase());

// Run a program. stdin, when given, carries the secret, never argv.
function run(cmd, args, stdin) {
  return new Promise(resolve => {
    const child = spawn(cmd, args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    child.stdout.setEncoding('utf8').on('data', d => { stdout += d; });
    child.stderr.setEncoding('utf8').on('data', d => { stderr += d; });
    child.on('error', err => resolve({ code: err.code === 'ENOENT' ? 'missing' : 1, stdout: '', stderr: err.message }));
    child.on('close', code => resolve({ code, stdout, stderr: stderr.trim() }));
    child.stdin.end(stdin ?? '');
  });
}

async function windowsHelper() {
  const source = fileURLToPath(new URL('Secrets.cs', import.meta.url));
  const hash = createHash('sha256').update(await readFile(source)).digest('hex').slice(0, 12);
  const dir = join(homedir(), '.itsademo', 'bin');
  const exe = join(dir, 'Secrets-' + hash + '.exe');
  if (await access(exe).then(() => true, () => false)) return exe;
  await mkdir(dir, { recursive: true });
  const tmp = exe + '.' + process.pid + '.tmp.exe';
  const csc = join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
  const built = await new Promise(resolve => execFile(csc, ['/nologo', '/reference:System.Security.dll', '/out:' + tmp, source], { windowsHide: true },
    (err, stdout) => resolve({ ok: !err, out: String(stdout).trim() })));
  if (!built.ok) throw new Error('Could not build the Windows password helper: ' + built.out);
  await rename(tmp, exe).catch(err => { if (!['EEXIST', 'EPERM'].includes(err.code)) throw err; });
  return exe;
}

// The system store: get returns null when nothing is saved.
export async function systemStore(platform = process.platform, SERVICE = 'ItsaDemo') {
  if (platform === 'win32') {
    const exe = await windowsHelper();
    const target = key => SERVICE + ':' + key;
    return {
      name: 'Windows Credential Manager',
      async get(key) { const r = await run(exe, ['get', target(key)]); if (r.code === 3) return null; if (r.code !== 0) throw new Error(r.stderr); return r.stdout; },
      async set(key, value) { const r = await run(exe, ['set', target(key)], value); if (r.code !== 0) throw new Error(r.stderr); },
      async delete(key) { const r = await run(exe, ['delete', target(key)]); return r.code === 0; },
    };
  }
  if (platform === 'darwin') {
    // security -i reads commands from stdin, so the value stays out of argv.
    const quote = v => '"' + v.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
    return {
      name: 'macOS Keychain',
      async get(key) { const r = await run('security', ['find-generic-password', '-s', SERVICE, '-a', key, '-w']); if (r.code === 0) return r.stdout.replace(/\n$/, ''); if (r.code === 44) return null; throw new Error(r.stderr); },
      async set(key, value) { const r = await run('security', ['-i'], 'add-generic-password -U -s ' + SERVICE + ' -a ' + key + ' -w ' + quote(value) + '\n'); if (r.code !== 0) throw new Error(r.stderr); },
      async delete(key) { const r = await run('security', ['delete-generic-password', '-s', SERVICE, '-a', key]); return r.code === 0; },
    };
  }
  if (platform === 'linux') {
    const probe = await run('secret-tool', ['--version']);
    if (probe.code === 'missing') return null;
    return {
      name: 'Secret Service',
      async get(key) { const r = await run('secret-tool', ['lookup', 'service', SERVICE, 'key', key]); if (r.code === 0 && r.stdout) return r.stdout; return null; },
      async set(key, value) { const r = await run('secret-tool', ['store', '--label=ItsaDemo ' + key, 'service', SERVICE, 'key', key], value); if (r.code !== 0) throw new Error(r.stderr); },
      async delete(key) { const r = await run('secret-tool', ['clear', 'service', SERVICE, 'key', key]); return r.code === 0; },
    };
  }
  return null;
}

// Names of remembered secrets. Values live only in the system store.
const indexFile = () => join(homedir(), '.itsademo', 'secrets.json');
async function readIndex() {
  try { return JSON.parse(await readFile(indexFile(), 'utf8')).remembered ?? []; } catch { return []; }
}
async function writeIndex(names) {
  await mkdir(join(homedir(), '.itsademo'), { recursive: true });
  await writeFile(indexFile(), JSON.stringify({ remembered: [...new Set(names)].sort() }, null, 2) + '\n');
}

// The question page. Built from text only; the values come back through a
// binding and are never put in the page's URL or written anywhere.
export function askPage(keys, { scenario, canRemember, storeName }) {
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const rows = keys.map((key, i) => `<label>${esc(label(key))}<input type="password" name="${esc(key)}" autocomplete="off" required ${i ? '' : 'autofocus'}></label>`).join('');
  return `<!doctype html><meta charset="utf-8"><title>ItsaDemo! needs ${keys.length === 1 ? 'a password' : 'passwords'}</title>
<style>body{font:15px/1.45 Montserrat,"Segoe UI",system-ui,sans-serif;background:#f7f7f7;color:#202124;margin:0;padding:24px}
h1{font-size:19px;margin:0 0 6px}p{margin:0 0 14px;color:#4a4b4f}label{display:block;font-weight:600;margin:12px 0}
input[type=password]{display:block;width:100%;box-sizing:border-box;margin-top:6px;padding:10px;border:1px solid #c9c9cc;border-radius:8px;font:inherit}
.keep{font-weight:400;display:flex;gap:8px;align-items:center}.row{display:flex;gap:10px;justify-content:flex-end;margin-top:18px}
button{font:inherit;font-weight:600;border-radius:8px;padding:9px 16px;border:1px solid #c9c9cc;background:#fff;cursor:pointer}
button.go{background:#d92d32;border-color:#d92d32;color:#fff}small{color:#6b6c70}</style>
<h1>ItsaDemo! needs ${keys.length === 1 ? 'a password' : 'passwords'}</h1>
<p>${scenario ? '“' + esc(scenario) + '” needs this to finish.' : 'This demo needs this to finish.'} ItsaDemo types it into the app at the right moment. It never appears on camera, in captions, in logs or in files.</p>
<form>${rows}
<label class="keep"><input type="checkbox" name="remember" ${canRemember ? 'checked' : 'disabled'}>Remember on this computer</label>
<small>${canRemember ? 'Saved in ' + esc(storeName) + '. Forget it any time with: itsademo secret forget' : 'This computer has no password store, so it is used for this recording only.'}</small>
<div class="row"><button type="button" onclick="itsademoAnswer(null)">Cancel</button><button class="go">Continue</button></div></form>
<script>document.querySelector('form').onsubmit=e=>{e.preventDefault();const f=new FormData(e.target);const v={};
for(const [k,x] of f.entries())if(k!=='remember')v[k]=x;itsademoAnswer({values:v,remember:f.has('remember')});};</script>`;
}

async function askInBrowser(keys, options) {
  const { chromium } = await import('playwright');
  let browser;
  for (const channel of ['chrome', 'msedge', undefined]) {
    try { browser = await chromium.launch({ channel, headless: false, args: ['--window-size=560,520'] }); break; } catch {}
  }
  if (!browser) throw new Error('ItsaDemo needs Chrome, Edge or Chromium to ask for ' + keys.join(', ') + '.');
  try {
    const page = await browser.newPage({ viewport: { width: 540, height: 440 } });
    const answer = new Promise(resolve => {
      page.exposeFunction('itsademoAnswer', resolve).catch(() => resolve(null));
      page.on('close', () => resolve(null));
      browser.on('disconnected', () => resolve(null));
    });
    await page.setContent(askPage(keys, options));
    await page.bringToFront();
    return await answer;
  } finally {
    await browser.close().catch(() => {});
  }
}

// Every secret a scenario needs, gathered before any browser records, so
// the recording itself runs unattended.
export async function gatherSecrets(keys, { scenario, store, ask = askInBrowser } = {}) {
  const values = new Map();
  if (!keys?.length) return values;
  const missing = [];
  for (const key of keys) {
    const env = process.env[envName(key)];
    if (env) values.set(key, env);
    else missing.push(key);
  }
  if (!missing.length) return values;
  store = store === undefined ? await systemStore() : store;
  for (const key of [...missing]) {
    const saved = store ? await store.get(key) : null;
    if (saved) {
      values.set(key, saved);
      missing.splice(missing.indexOf(key), 1);
    }
  }
  if (!missing.length) return values;
  const reply = await ask(missing, { scenario, canRemember: Boolean(store), storeName: store?.name });
  if (!reply) throw new Error('No ' + missing.join(', ') + ' was given. Nothing was recorded.');
  for (const key of missing) {
    const value = reply.values?.[key];
    if (typeof value !== 'string' || !value) throw new Error('No ' + key + ' was given. Nothing was recorded.');
    values.set(key, value);
  }
  if (reply.remember && store) {
    for (const key of missing) await store.set(key, values.get(key));
    await writeIndex([...(await readIndex()), ...missing]);
  }
  return values;
}

export async function listSecrets() {
  return readIndex();
}

export async function forgetSecret(key, store) {
  if (!secretKey.test(key)) throw new Error('A secret name uses a-z, 0-9 and -, such as rocketease-password.');
  store = store === undefined ? await systemStore() : store;
  const removed = store ? await store.delete(key) : false;
  await writeIndex((await readIndex()).filter(name => name !== key));
  return removed;
}

export async function setSecret(key) {
  await forgetSecret(key);
  await gatherSecrets([key], { scenario: 'itsademo secret set' });
}

// Replace every secret value in a message before it is shown or stored.
export function hide(text, values) {
  let out = String(text);
  for (const value of values?.values() ?? []) if (value) out = out.split(value).join('[secret]');
  return out;
}
