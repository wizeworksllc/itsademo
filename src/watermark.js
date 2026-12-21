import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function watermarkOverlay(viewport, dir) {
  const badge = await watermark(viewport);
  return badge.overlay(dir);
}

// Export policy lives here, outside editable scenarios and custom brands.
// Keep the image in output space, after any crop, zoom, or transition.
const widthHD = 256, heightHD = 78;

// Build the extension's packaged artwork from the original, never from a prior export.
export async function watermarkArtwork() {
  const { createCanvas, loadImage } = await import('@napi-rs/canvas');
  const mark = await loadImage(await readFile(new URL('../images/logo-full-with-domain.png', import.meta.url)));
  const badge = createCanvas(widthHD * 4, heightHD * 4);
  const ctx = badge.getContext('2d');
  ctx.scale(4, 4);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#17171d33';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(1, 1, widthHD - 2, heightHD - 2, 14);
  ctx.fill();
  ctx.stroke();
  ctx.imageSmoothingQuality = 'high';
  const logoWidth = widthHD - 28, logoHeight = logoWidth * mark.height / mark.width;
  ctx.drawImage(mark, 14, (heightHD - logoHeight) / 2, logoWidth, logoHeight);
  return badge;
}

export function watermarkLayout({ width, height }) {
  const scale = Math.min(width / 1920, height / 1080);
  const even = n => 2 * Math.max(1, Math.round(n * scale / 2));
  const w = even(widthHD), h = even(heightHD);
  const margin = 2 * Math.round(12 * scale);
  return { width: w, height: h, x: width - margin - w, y: height - margin - h };
}

export async function watermark(viewport) {
  const { createCanvas } = await import('@napi-rs/canvas');
  const { x, y, width, height } = watermarkLayout(viewport);
  const badge = createCanvas(width, height);
  const ctx = badge.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(await watermarkArtwork(), 0, 0, badge.width, badge.height);
  return {
    draw(target) { target.drawImage(badge, x, y); },
    async overlay(dir) {
      const file = join(dir, 'itsademo-watermark.png');
      await writeFile(file, badge.toBuffer('image/png'), { flag: 'wx' });
      return { input: ['-threads', '1', '-i', file], filter: 'overlay=x=' + x + ':y=' + y + ':eof_action=repeat' };
    }
  };
}
