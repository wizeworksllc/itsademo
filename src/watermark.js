import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function watermarkOverlay(viewport, dir) {
  const badge = await watermark(viewport);
  return badge.overlay(dir);
}

// Export policy lives here, outside editable scenarios and custom brands.
// Keep the image in output space, after any crop, zoom, or transition.
export async function watermark({ width, height }) {
  const { createCanvas, loadImage } = await import('@napi-rs/canvas');
  const mark = await loadImage(await readFile(new URL('../images/logo-full-with-domain.png', import.meta.url)));
  const scale = Math.min(width / 1920, height / 1080);
  const badge = createCanvas(2 * Math.max(1, Math.round(108 * scale)), 2 * Math.max(1, Math.round(33 * scale)));
  const ctx = badge.getContext('2d');
  ctx.scale(badge.width / 216, badge.height / 66);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#17171d33';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(1, 1, 214, 64, 12);
  ctx.fill();
  ctx.stroke();
  ctx.imageSmoothingQuality = 'high';
  const logoHeight = 192 * mark.height / mark.width;
  ctx.drawImage(mark, 12, (66 - logoHeight) / 2, 192, logoHeight);
  const margin = 2 * Math.round(12 * scale);
  const x = width - margin - badge.width, y = height - margin - badge.height;
  return {
    draw(target) { target.drawImage(badge, x, y); },
    async overlay(dir) {
      const file = join(dir, 'itsademo-watermark.png');
      await writeFile(file, badge.toBuffer('image/png'), { flag: 'wx' });
      return { input: ['-threads', '1', '-i', file], filter: 'overlay=x=' + x + ':y=' + y + ':eof_action=repeat' };
    }
  };
}
