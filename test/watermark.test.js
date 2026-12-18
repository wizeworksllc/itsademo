import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { readFile } from 'node:fs/promises';
import { watermark } from '../src/watermark.js';

test('the extension and renderer use the same symbol, wordmark and domain', async () => {
  const view = { width: 1920, height: 1080 };
  const ctx = createCanvas(view.width, view.height).getContext('2d');
  (await watermark(view)).draw(ctx);
  const badge = await loadImage(await readFile(new URL('../extension/watermark.png', import.meta.url)));
  const x = view.width - badge.width - 24, y = view.height - badge.height - 24;
  const pixels = () => ctx.getImageData(x, y, badge.width, badge.height).data;
  const expected = pixels();
  ctx.clearRect(0, 0, view.width, view.height);
  ctx.drawImage(badge, x, y);
  assert.deepEqual(pixels(), expected);
  const count = (left, top, w, h, matches) => {
    const { data } = ctx.getImageData(x + left, y + top, w, h);
    let total = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (matches(data[i], data[i+1], data[i+2])) total++;
    }
    return total;
  };
  const red = (r, g, b) => r > 160 && g < 150 && b < 150;
  assert.ok(count(10, 8, 50, 50, red) > 500, 'play symbol');
  assert.ok(count(63, 12, 130, 27, (r, g, b) => Math.max(r,g,b) < 100) > 500, 'wordmark');
  assert.ok(count(63, 41, 110, 18, red) > 100, 'domain below wordmark');
});
