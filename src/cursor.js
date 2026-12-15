// Executed inside each new document. A closed shadow root isolates the cursor
// from page styling. Pointer events still go to the real browser controls.
export function installCursor({ highlights = true, color = '#d92d32' } = {}) {
  if (window !== top) return;
  const host = document.createElement('div');
  host.style.cssText = 'all:initial!important;position:fixed!important;top:0!important;left:0!important;' +
    'pointer-events:none!important;z-index:2147483647!important;width:0!important;height:0!important';
  const shadow = host.attachShadow({ mode: 'closed' });
  shadow.innerHTML = `<div style="position:absolute;width:32px;height:32px;border:3px solid ${color};border-radius:50%;margin:-19px;opacity:0"></div>
    <svg width="26" height="32" viewBox="0 0 26 32" style="margin:-3px;filter:drop-shadow(0 2px 2px #0005)">
      <path fill="#17181b" stroke="white" stroke-width="2" stroke-linejoin="round" d="M3 3L4 25L10 19L15 29L20 26L15 17L24 16Z"/>
    </svg>`;
  function move(event) {
    if (!host.isConnected) document.documentElement.append(host);
    host.style.setProperty('transform', 'translate(' + event.clientX + 'px,' + event.clientY + 'px)', 'important');
  }
  window.addEventListener('mousemove', move, true);
  // A select picker is in the browser's top layer, above every z-index.
  // Keep our pointer in that layer only for the duration of the menu.
  window.addEventListener('itsademo:picker', event => {
    if (event.detail && host.isConnected) {
      host.popover = 'manual';
      host.showPopover();
    } else {
      host.removeAttribute('popover');
    }
  });
  window.addEventListener('mousedown', event => {
    move(event);
    if (!highlights) return;
    shadow.firstElementChild.animate([
      { opacity: 1, transform: 'scale(.35)' },
      { opacity: 0, transform: 'scale(1.55)' }
    ], { duration: 420, easing: 'ease-out' });
  }, true);
}

export async function glide(page, locator, position, horizontal = .5) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (!box) throw new Error('Target has no visible bounds');
  const offset = { x: box.width * horizontal, y: box.height / 2 };
  const x = box.x + offset.x, y = box.y + offset.y;
  const dx = x - position.x, dy = y - position.y;
  const distance = Math.hypot(dx, dy);
  const duration = Math.min(1150, 180 + Math.sqrt(distance) * 24);
  const bend = Math.min(0.075, 48 / Math.max(1, distance));
  const start = performance.now();
  let t;
  do {
    t = Math.min(1, (performance.now() - start) / duration);
    // Minimum-jerk motion with a shallow arc and no jump at either end.
    const p = t ** 3 * (10 - 15 * t + 6 * t ** 2);
    const curve = 4 * bend * p * (1 - p);
    await page.mouse.move(position.x + dx * p - dy * curve, position.y + dy * p + dx * curve);
    if (t < 1) await new Promise(resolve => setTimeout(resolve, 14));
  } while (t < 1);
  Object.assign(position, { x, y });
  return offset;
}

export async function highlight(locator, { label, duration }, color = '#d92d32') {
  await locator.scrollIntoViewIfNeeded();
  await locator.evaluate(async (element, { label, duration, color }) => {
    const box = element.getBoundingClientRect();
    const ring = document.createElement('div');
    ring.setAttribute('aria-hidden', 'true');
    Object.assign(ring.style, {
      position: 'fixed', pointerEvents: 'none', zIndex: '2147483646',
      left: box.left - 6 + 'px', top: box.top - 6 + 'px',
      width: box.width + 12 + 'px', height: box.height + 12 + 'px',
      boxSizing: 'border-box', border: '3px solid ' + color, borderRadius: '10px',
      boxShadow: '0 0 0 2px #ffffffcc, 0 4px 18px #0002',
    });
    document.documentElement.append(ring);
    try {
      if (label) {
        const tag = document.createElement('span');
        tag.textContent = label;
        Object.assign(tag.style, {
          position: 'absolute', background: color, color: 'white', borderRadius: '6px',
          font: '600 18px/1.4 "Segoe UI", sans-serif', padding: '6px 13px',
          width: 'max-content', maxWidth: '60vw', boxShadow: '0 3px 10px #0002',
        });
        ring.append(tag);
        tag.style.left = Math.min(0, innerWidth - box.left - tag.offsetWidth - 12) + 'px';
        const above = box.top > tag.offsetHeight + 20;
        tag.style[above ? 'bottom' : 'top'] = 'calc(100% + 9px)';
      }
      await ring.animate([{ opacity: 0 }, { opacity: 1, offset: 0.1 },
        { opacity: 1, offset: 0.9 }, { opacity: 0 }], duration).finished;
    } finally {
      ring.remove();
    }
  }, { label, duration, color });
}
