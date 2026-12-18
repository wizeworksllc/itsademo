import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function watermarkOverlay(viewport, dir) {
  const badge = await watermark(viewport);
  return badge.overlay(dir);
}

// Export policy lives here, outside editable scenarios and custom brands.
// Keep the image in output space, after any crop, zoom, or transition.
export async function watermark({ width, height }) {
  const { createCanvas, loadImage, GlobalFonts } = await import('@napi-rs/canvas');
  const font = createRequire(import.meta.url).resolve('@fontsource/inter/files/inter-latin-700-normal.woff2');
  GlobalFonts.registerFromPath(font, 'DemoWatermark');
  const mark = await loadImage(await readFile(new URL('../images/logo-mark.png', import.meta.url)));
  const scale = Math.min(width / 1920, height / 1080);
  const badge = createCanvas(2 * Math.max(1, Math.round(100 * scale)), 2 * Math.max(1, Math.round(24 * scale)));
  const ctx = badge.getContext('2d');
  ctx.scale(badge.width / 200, badge.height / 48);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#17171d33';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(1, 1, 198, 46, 12);
  ctx.fill();
  ctx.stroke();
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(mark, 12, 10, 26, 28);
  ctx.fillStyle = '#202126';
  ctx.font = '21px DemoWatermark';
  ctx.textBaseline = 'middle';
  ctx.fillText('itsademo.app', 46, 23, 142);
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
