import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const exec = promisify(execFile);

export async function fitWindow(page, { width, height }) {
  const cdp = await page.context().newCDPSession(page);
  try {
    const { windowId, bounds } = await cdp.send('Browser.getWindowForTarget');
    if (bounds.windowState !== 'normal') {
      await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } });
    }
    await cdp.send('Browser.setWindowBounds', { windowId, bounds: { width, height } });
  } finally {
    await cdp.detach();
  }
}

// Resolve only the browser launched for this run. Never fall back to the
// foreground window, title matching, or the desktop.
async function chromePid(page) {
  const browser = page.context().browser();
  const cdp = await browser.newBrowserCDPSession();
  try {
    const { processInfo } = await cdp.send('SystemInfo.getProcessInfo');
    const pid = processInfo.find(p => p.type === 'browser')?.id;
    if (!Number.isSafeInteger(pid) || pid <= 0) throw new Error('No browser process ID');
    return String(pid);
  } finally {
    await cdp.detach();
  }
}

export async function compileCapture(tmp) {
  const exe = join(tmp, 'CaptureWindow.exe');
  const compiler = join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
  await exec(compiler, ['/nologo', '/r:System.Drawing.dll', '/out:' + exe,
    fileURLToPath(new URL('CaptureWindow.cs', import.meta.url))], { windowsHide: true });
  return exe;
}

export async function windowFeed(exe, page, onFrame, onFailure) {
  const pid = await chromePid(page);
  const input = spawn(exe, [pid], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let stopping = false, errors = '';
  const exited = new Promise(resolve => input.once('close', resolve));
  const detach = async () => {
    stopping = true;
    input.kill();
    await exited;
  };
  const first = new Promise((resolve, reject) => {
    let ready = false;
    const fail = error => {
      if (stopping) return;
      if (ready) onFailure(error);
      else reject(error);
    };
    const timeout = setTimeout(() => fail(new Error('Timed out waiting for a browser window frame')), 10000);
    input.stderr.on('data', chunk => { errors = (errors + chunk).slice(-1000); });
    input.on('error', fail);
    input.on('close', () => {
      clearTimeout(timeout);
      fail(new Error('Window capture stopped. ' + errors));
    });
    // Each JPEG from the helper is prefixed with its little-endian byte length.
    let buffer = Buffer.alloc(0);
    input.stdout.on('data', data => {
      if (stopping) return;
      buffer = Buffer.concat([buffer, data]);
      while (buffer.length >= 4) {
        const end = buffer.readUInt32LE() + 4;
        if (end > 32 * 1024 * 1024) return fail(new Error('Invalid window capture frame'));
        if (buffer.length < end) break;
        onFrame(buffer.subarray(4, end));
        buffer = buffer.subarray(end);
        if (!ready) {
          ready = true;
          clearTimeout(timeout);
          resolve();
        }
      }
    });
  });
  try {
    await first;
    return { detach };
  } catch (err) {
    await detach();
    throw err;
  }
}
