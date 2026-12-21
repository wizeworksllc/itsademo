import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { loadBrand } from './brand.js';
import { createCanvas, GlobalFonts, ImageData, loadImage } from '@napi-rs/canvas';
import { cropAt, ease } from './camera.js';
import { watermark, watermarkLayout } from './watermark.js';

const fps = 30;
const require = createRequire(import.meta.url);
for (const font of ['Montserrat', 'Inter']) {
  for (const weight of [600, 800]) {
    const name = font.toLowerCase();
    const path = require.resolve('@fontsource/' + name + '/files/' + name + '-latin-' + weight + '-normal.woff2');
    GlobalFonts.registerFromPath(path, font + weight);
  }
}

function text(ctx, font, value, x, y, size, max, color, align = 'left', weight = 600) {
  ctx.font = size + 'px ' + font + weight;
  const width = ctx.measureText(value).width;
  if (width > max) ctx.font = size * max / width + 'px ' + font + weight;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(value, x, y);
}

function caption(ctx, value, w, h, unit, embedded, { font, ink }) {
  const line = value.trim().replace(/\s+/g, ' ');
  ctx.font = 34 * unit + 'px ' + font + '600';
  let lines = [line];
  // Reserve space for the full logo, its margin and the caption background.
  const badge = watermarkLayout({ width: w, height: h });
  const maxLine = Math.min(w * .71, 2 * (badge.x - w / 2 - 36 * unit));
  if (ctx.measureText(line).width >= maxLine) {
    const spaces = [...line.matchAll(/ /g)].map(m => m.index);
    const dist = x => Math.abs(line.length / 2 - x);
    const at = spaces.sort((a, b) => dist(a) - dist(b))[0] ?? Math.floor(line.length / 2);
    lines = [line.slice(0, at), line.slice(at).trimStart()];
  }
  const size = (lines.length === 1 ? 34 : 30) * unit;
  const center = embedded ? h * .953 : h - (lines.length === 1 ? 78 : 95) * unit;
  if (!embedded) {
    ctx.font = size + 'px ' + font + '600';
    const width = Math.min(maxLine, Math.max(...lines.map(l => ctx.measureText(l).width))) + 48 * unit;
    const height = (lines.length === 1 ? 68 : 100) * unit;
    ctx.fillStyle = '#141519e6';
    ctx.beginPath();
    ctx.roundRect((w - width) / 2, center - height / 2, width, height, 12 * unit);
    ctx.fill();
  }
  lines.forEach((l, i) => text(ctx, font, l, w / 2, center + (i - (lines.length - 1) / 2) * 36 * unit,
    size, maxLine, embedded ? ink : '#fff', 'center'));
}

// Fit the visible artwork, accounting for export padding on a transparent
// canvas or a white artboard. Keep the original image at its native resolution.
async function artwork(path, whiteBackground) {
  const image = await loadImage(path);
  const scale = Math.min(1, 512 / Math.max(image.width, image.height));
  const w = Math.max(1, Math.round(image.width * scale));
  const h = Math.max(1, Math.round(image.height * scale));
  const sample = createCanvas(w, h).getContext('2d');
  sample.drawImage(image, 0, 0, w, h);
  const pixels = sample.getImageData(0, 0, w, h).data;
  let left = w, right = 0, top = h, bottom = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (pixels[i+3] < 12 || (whiteBackground && Math.min(pixels[i], pixels[i+1], pixels[i+2]) > 247)) continue;
      left = Math.min(left, x);
      right = Math.max(right, x + 1);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y + 1);
    }
  }
  if (left >= right || top >= bottom) return { image, x: 0, y: 0, width: image.width, height: image.height };
  const dx = image.width / w, dy = image.height / h;
  left = Math.max(0, left - 2);
  top = Math.max(0, top - 2);
  return { image, x: left * dx, y: top * dy, width: (Math.min(w, right + 2) - left) * dx,
    height: (Math.min(h, bottom + 2) - top) * dy };
}

async function layout(spec) {
  const { width: w, height: h } = spec.viewport;
  const { title, subtitle, outro } = spec.presentation;
  const brand = spec.brand ?? await loadBrand();
  const { font, ink, accent, background: paper } = brand;
  const [logo, mark] = await Promise.all([artwork(brand.logo, paper.toLowerCase() === '#ffffff'), artwork(brand.mark, true)]);
  const canvas = createCanvas(w, h), ctx = canvas.getContext('2d');
  const u = Math.min(w / 1920, h / 1080);
  const draw = (image, x, cy, width, height, centered = false) => {
    const fit = Math.min(width / image.width, height / image.height);
    const dw = image.width * fit, dh = image.height * fit;
    ctx.drawImage(image.image, image.x, image.y, image.width, image.height,
      centered ? x - dw / 2 : x, cy - dh / 2, dw, dh);
  };
  function card(end, ms) {
    const t = 1 - (1 - Math.min(ms / 650, 1)) ** 4;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    if (end) {
      const width = (730 + 50 * t) * u;
      draw(logo, w / 2, h * .47, width, width * .32, true);
      ctx.globalAlpha = ease((ms - 240) / 440);
      text(ctx, font, outro, w / 2, h * .645 + (1 - t) * 45 * u, 49 * u, w * .85, accent, 'center');
    } else {
      const x = .085 * w;
      const width = 510 * u;
      if (title !== brand.name) draw(logo, x, h * .16, 265 * u, 90 * u);
      // A pair of viewfinder corners echoes the recording frame on the brand board.
      const cx = .765 * w, cy = .5 * h;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 9 * u;
      ctx.lineCap = 'round';
      for (const sign of [-1, 1]) {
        const a = cx + sign * (width * .6 + (1 - t) * 86 * u);
        const b = cy + sign * width * .68;
        ctx.beginPath();
        ctx.moveTo(a - sign * 80 * u, b);
        ctx.arcTo(a, b, a, b - sign * 80 * u, 32 * u);
        ctx.lineTo(a, b - sign * 80 * u);
        ctx.stroke();
      }
      draw(mark, cx, cy + (1 - t) * 70 * u, width, width * 1.11, true);
      ctx.globalAlpha = t;
      const titleY = h * .49 + (1 - t) * 45 * u;
      if (title === brand.name) draw(logo, x, titleY, w * .46, 148 * u);
      else text(ctx, font, title, x, titleY, 141 * u, w * .47, ink, 'left', 800);
      ctx.globalAlpha = ease((ms - 140) / 400);
      if (subtitle) text(ctx, font, subtitle, x, h * .62, 48 * u, w * .47, accent);
    }
    ctx.globalAlpha = 1;
    if (!end && ms > 2100) {
      ctx.globalAlpha = ease((ms - 2100) / 300);
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
    }
  }

  // Keep the caption area outside the viewport, including during close-ups.
  const embedded = spec.embedded !== false;
  const scale = embedded ? (spec.captions === 'burn' ? .825 : .875) : 1;
  const fw = w * scale, fh = h * scale, left = (w - fw) / 2, top = embedded ? h * .082 : 0;
  const shadow = createCanvas(w, h), base = shadow.getContext('2d');
  base.fillStyle = paper;
  base.fillRect(0, 0, w, h);
  base.shadowColor = '#16171a2b';
  base.shadowBlur = 24 * u;
  base.shadowOffsetY = 5 * u;
  base.fillStyle = 'white';
  base.beginPath();
  base.roundRect(left, top, fw, fh, 15 * u);
  base.fill();

  function body(source, camera, ms, cue) {
    const crop = cropAt(camera.moves, ms);
    ctx.save();
    if (embedded) {
      const scene = camera.scenes.findLast(s => s.start <= ms);
      ctx.drawImage(shadow, 0, 0);
      draw(logo, left, top / 2, 240 * u, 48 * u);
      const label = String(scene.index + 1).padStart(2, '0') + '  /  ' + String(spec.scenes).padStart(2, '0');
      text(ctx, font, label, w - left, top / 2, 25 * u, w * .09, accent, 'right', 800);
      text(ctx, font, scene.name, w - left - 140 * u, top / 2, 28 * u, w * .48, ink, 'right');
      ctx.beginPath();
      ctx.roundRect(left, top, fw, fh, 15 * u);
      ctx.clip();
    }
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, crop.x * w, crop.y * h, w * crop.size, h * crop.size, left, top, fw, fh);
    ctx.restore();
    if (cue) caption(ctx, cue.text, w, h, u, embedded, brand);
    const change = camera.scenes.find(s => s.duration && Math.abs(ms - s.start) <= s.duration / 2);
    if (!change) return;
    const p = (ms - change.start) / change.duration + .5;
    if (spec.presentation.transition === 'fade') {
      ctx.globalAlpha = ease(1 - Math.abs(2 * p - 1));
      ctx.fillStyle = paper;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
    } else {
      const front = ease(p * 2.2) * 1.26 - .05;
      const back = ease((p - 1) * 2.2 + 1) * 1.26 - .05;
      ctx.save();
      ctx.transform(1, 0, -.15 * w / h, 1, 0, 0);
      ctx.fillStyle = accent;
      ctx.fillRect(back * w, 0, (front - back) * w, h);
      ctx.fillStyle = ink;
      ctx.fillRect(back * w, 0, Math.max(0, front - back - .045) * w, h);
      ctx.restore();
    }
  }
  return { canvas, ctx, body, card };
}

// Process one decoded frame at a time. The live capture has already ended,
// so a slow renderer cannot delay clicks or move any narration cues.
export async function compose(tmp, draft, spec, camera, cues) {
  const { width, height } = spec.viewport;
  const { canvas, ctx, body, card } = await layout(spec);
  const intro = spec.presentation.title ? 72 : 0;
  const outro = spec.presentation.outro ? 60 : 0;
  const file = join(tmp, 'presentation.mp4');
  const source = createCanvas(width, height), input = source.getContext('2d');
  const pixels = new ImageData(width, height);
  const buffer = Buffer.from(pixels.data.buffer);
  const badge = await watermark(spec.viewport);
  const snapshot = () => {
    badge.draw(ctx);
    return Buffer.from(canvas.data());
  };
  let frames = 0;
  async function* paint(chunks) {
    for (let i = 0; i < intro; i++) {
      card(false, i * 1000 / fps);
      yield snapshot();
    }
    let used = 0;
    for await (const chunk of chunks) {
      for (let at = 0; at < chunk.length;) {
        const n = chunk.copy(buffer, used, at);
        used += n;
        at += n;
        if (used !== buffer.length) continue;
        used = 0;
        input.putImageData(pixels, 0, 0);
        const ms = frames++ * 1000 / fps;
        camera.drawHighlights?.(input, ms);
        const cue = spec.captions === 'burn' && cues.find(c => c.start <= ms && ms < c.end);
        body(source, camera, ms, cue);
        if (intro && ms < 300) {
          ctx.globalAlpha = 1 - ease(ms / 300);
          ctx.fillStyle = 'white';
          ctx.fillRect(0, 0, width, height);
          ctx.globalAlpha = 1;
        }
        yield snapshot();
      }
    }
    if (used || !frames) throw new Error('Incomplete presentation footage');
    if (outro) input.drawImage(canvas, 0, 0);
    for (let i = 0; i < outro; i++) {
      card(true, i * 1000 / fps);
      if (i < 10) {
        ctx.globalAlpha = 1 - ease(i / 10);
        ctx.drawImage(source, 0, 0);
        ctx.globalAlpha = 1;
      }
      yield snapshot();
    }
  }
  const ffmpeg = process.env.ITSADEMO_FFMPEG || 'ffmpeg';
  const raw = ['-f', 'rawvideo', '-pix_fmt', 'rgba'];
  // Extension uploads are untrusted variable-rate movies. Decode only local
  // MOV-family video and bound both the decoded size and the output timeline.
  const decode = camera.tabSource ? [
    '-xerror', '-protocol_whitelist', 'file', '-f', 'mov', '-enable_drefs', '0',
    '-max_pixels', camera.tabSource.screen ? '8912896' : '2228224', '-threads', '2',
    ...(camera.tabSource.screen ? [] : ['-noautorotate']), '-i', draft,
    '-map', '0:v:0', '-an', '-sn', '-dn', '-vf',
    'fps=30,tpad=stop_mode=clone:stop=' + (fps + (camera.tabSource.extraFrames ?? 0)) + ',scale=' + width + ':' + height,
    '-frames:v', String(camera.tabSource.frames), '-threads', '2'
  ] : ['-i', draft];
  const decoder = spawn(ffmpeg, ['-v', 'error', ...decode, ...raw, 'pipe:1'], { windowsHide: true });
  const encoder = spawn(ffmpeg, ['-v', 'error', '-n', ...raw, '-s', width + 'x' + height,
    '-framerate', String(fps), '-i', 'pipe:0', '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
    '-threads', '4', '-preset', 'veryfast', '-crf', '15', '-movflags', '+faststart', file], { windowsHide: true });
  const watch = proc => new Promise((resolve, reject) => {
    let error = '';
    proc.stderr.on('data', data => { error = (error + data).slice(-2000); });
    proc.on('error', reject);
    proc.on('close', code => code === 0 ? resolve() : reject(new Error(error || 'FFmpeg exited ' + code)));
  });
  const jobs = [watch(decoder), watch(encoder), pipeline(decoder.stdout, paint, encoder.stdin)];
  try {
    await Promise.all(jobs);
  } catch (err) {
    decoder.kill();
    encoder.kill();
    await Promise.allSettled(jobs);
    throw err;
  }
  return { file, duration: (intro + frames + outro) / fps, offset: intro * 1000 / fps };
}
