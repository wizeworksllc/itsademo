import { spawn } from 'node:child_process';
import { windowFeed } from './window.js';

const fps = 30;

// The popup's document is captured by its own Playwright page. Never pick
// a foreground OS window or include another window's title or address bar.
async function popupLayer(parent) {
  const { createCanvas, loadImage } = await import('@napi-rs/canvas');
  const background = await loadImage(parent);
  const { width, height } = background;
  const canvas = createCanvas(width, height), ctx = canvas.getContext('2d');
  return async jpeg => {
    const child = await loadImage(jpeg);
    const scale = Math.min(width * .94 / child.width, height * .9 / child.height);
    const w = Math.round(child.width * scale), h = Math.round(child.height * scale);
    ctx.drawImage(background, 0, 0);
    ctx.fillStyle = '#10182788';
    ctx.fillRect(0, 0, width, height);
    ctx.save();
    ctx.shadowColor = '#0006';
    ctx.shadowBlur = 26;
    ctx.drawImage(child, Math.round((width-w)/2), Math.round((height-h)/2), w, h);
    ctx.restore();
    return canvas.toBuffer('image/jpeg', 95);
  };
}

// Chromium sends frames only when content changes. Repeat the latest frame on a
// real-time clock so pauses and typing survive FFmpeg's constant-rate input.
export function recorder(file, { width, height }, nativeWindow = false, badge) {
  const fit = 'scale=' + width + ':' + height + ':force_original_aspect_ratio=decrease:out_range=tv,' +
    'pad=' + width + ':' + height + ':(ow-iw)/2:(oh-ih)/2,setsar=1';
  const encoder = spawn(process.env.ITSADEMO_FFMPEG || 'ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-n',
    '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', 'pipe:0',
    ...(badge ? [...badge.input, '-filter_complex', '[0:v]' + fit + '[base];[base][1:v]' + badge.filter] : ['-vf', fit]),
    '-an', '-c:v', 'libx264', '-threads', '4', '-preset', 'veryfast', '-crf', '16',
    '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-movflags', '+faststart', file,
  ], { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
  let errors = '', failure, done = false;
  encoder.stderr.on('data', chunk => { errors = (errors + chunk).slice(-2000); });
  encoder.stdin.on('error', err => { failure = err; });
  encoder.on('error', err => {
    failure = err.code === 'ENOENT' ? new Error('FFmpeg missing. Install ffmpeg or set ITSADEMO_FFMPEG.') : err;
  });
  const closed = new Promise(resolve => encoder.once('close', code => {
    if (code !== 0 && (!failure || errors)) {
      failure = new Error('FFmpeg failed: ' + (errors.trim() || 'exit ' + code));
    }
    resolve();
  }));

  let session, frame, timer, start, sent = 0, elapsed = 0;
  function check() {
    if (failure) throw failure;
  }
  function tick() {
    if (failure || !frame || encoder.stdin.writableNeedDrain) return;
    const due = Math.ceil((elapsed + performance.now() - start) * fps / 1000);
    while (sent < due) {
      sent++;
      if (!encoder.stdin.write(frame)) break;
    }
  }
  async function pause() {
    if (!session) return;
    clearInterval(timer);
    tick();
    elapsed += performance.now() - start;
    const previous = session;
    session = undefined;
    await previous.detach().catch(() => {});
  }
  async function still(jpeg, popup) {
    await pause();
    const composite = popup ? await popupLayer(frame) : null;
    frame = composite ? await composite(jpeg) : jpeg;
    const source = { detach: async () => {} };
    session = source;
    start = performance.now();
    timer = setInterval(tick, 12);
    // Refresh only with individually approved frames. Keep the original
    // opener as the backdrop instead of compositing over previous updates.
    return async jpeg => {
      const next = composite ? await composite(jpeg) : jpeg;
      if (session === source) frame = next;
    };
  }
  async function follow(page, popup = false) {
    await pause();
    check();
    await page.bringToFront();
    if (nativeWindow && !popup) {
      session = await windowFeed(nativeWindow, page, jpeg => { frame = jpeg; }, err => { failure = err; });
      start = performance.now();
      timer = setInterval(tick, 12);
      return;
    }
    const cdp = await page.context().newCDPSession(page);
    const composite = nativeWindow && popup ? await popupLayer(frame) : null;
    const first = await page.screenshot({ type: 'jpeg', quality: 95 });
    frame = composite ? await composite(first) : first;
    session = cdp;
    start = performance.now();
    timer = setInterval(tick, 12);
    cdp.on('Page.screencastFrame', async ({ data, sessionId }) => {
      if (session !== cdp) return;
      try {
        const jpeg = Buffer.from(data, 'base64');
        const next = composite ? await composite(jpeg) : jpeg;
        if (session === cdp) frame = next;
      } catch (error) {
        if (session === cdp) failure = error;
      }
      cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 95, everyNthFrame: 1 });
  }
  async function finish() {
    await pause();
    check();
    // Drain any backlog from a slower encoder without losing the final hold.
    while (sent < Math.ceil(elapsed * fps / 1000)) {
      check();
      await new Promise((resolve, reject) => encoder.stdin.write(frame, err => err ? reject(err) : resolve()));
      sent++;
    }
    encoder.stdin.end();
    await closed;
    check();
    done = true;
    return sent / fps;
  }
  async function abort() {
    clearInterval(timer);
    if (session) await session.detach().catch(() => {});
    if (!done) {
      encoder.stdin.destroy();
      encoder.kill();
      await closed;
    }
  }
  // Only captured time counts. Login, manual checkpoints and tab switches are excluded.
  const time = () => Math.round(elapsed + (session ? performance.now() - start : 0));
  return { follow, still, pause, finish, abort, check, time };
}
