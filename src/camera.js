import { setTimeout as sleep } from 'node:timers/promises';

export const wide = { x: 0, y: 0, size: 1 };
const clamp = (x, max = 1) => Math.min(Math.max(0, x), max);
export function ease(t) {
  const x = clamp(t);
  return x * x * (3 - 2 * x);
}

// Crops are fractions of the encoded frame. Preserve its aspect ratio and
// leave breathing room around large targets, even near the edge of the page.
export function frameTarget(box, metrics, viewport, zoom = 2) {
  const { width, height, left, top } = metrics;
  const scale = Math.min(viewport.width / width, viewport.height / height);
  const dx = scale / viewport.width, dy = scale / viewport.height;
  const size = Math.min(1, Math.max(1 / zoom, box.width * dx * 1.18, box.height * dy * 1.22));
  const x = .5 + (left + box.x + box.width / 2 - width / 2) * dx;
  const y = .5 + (top + box.y + box.height / 2 - height / 2) * dy;
  return { x: clamp(x - size / 2, 1 - size), y: clamp(y - size / 2, 1 - size), size };
}

export function cropAt(moves, ms) {
  const move = moves.findLast(m => m.start <= ms);
  if (!move) return wide;
  if (!move.duration || ms >= move.start + move.duration) return move.to;
  const t = ease((ms - move.start) / move.duration);
  const mix = key => move.from[key] + t * (move.to[key] - move.from[key]);
  return { x: mix('x'), y: mix('y'), size: mix('size') };
}

export function camera(spec, video, native) {
  const moves = [], scenes = [];
  async function scene(step) {
    const duration = scenes.length && ['fade', 'wipe'].includes(spec.presentation.transition) ? 600 : 0;
    const start = video.time() + duration / 2;
    scenes.push({ start, duration, name: step.scene, index: step.index });
    moves.push({ start, duration: 0, to: wide });
    if (duration) await sleep(duration);
  }
  async function move(page, locator, step) {
    let to = wide;
    if (locator) {
      await locator.scrollIntoViewIfNeeded();
      const box = await locator.boundingBox();
      if (!box) throw new Error('Camera target has no visible bounds');
      const metrics = await page.evaluate(native => {
        if (!native) return { width: innerWidth, height: innerHeight, left: 0, top: 0 };
        const border = Math.max(0, (outerWidth - innerWidth) / 2);
        return { width: outerWidth, height: outerHeight, left: border, top: outerHeight - innerHeight - border };
      }, native);
      to = frameTarget(box, metrics, spec.viewport, step.zoom);
    }
    const start = video.time();
    moves.push({ start, duration: step.duration, from: cropAt(moves, start), to });
    await sleep(step.duration);
  }
  return { scene, move, scenes, moves };
}
