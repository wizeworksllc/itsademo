import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { basename, dirname, extname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse } from 'yaml';
import { loadBrand } from './brand.js';
import { assess, loadReview, sceneShows } from './review.js';

const actions = {
  navigate: ['url', 'startLink', 'startWhen', 'startTimeout'],
  click: ['target', 'popup', 'outcome'],
  previewSignIn: ['target', 'origin', 'duration', 'callbackPath', 'maskRegion'],
  privateSignIn: ['target', 'origin', 'readyWhen', 'duration', 'callbackPath', 'maskRegion', 'capture'],
  hover: ['target'],
  scroll: ['target'],
  highlight: ['target', 'label', 'duration'],
  focus: ['target', 'zoom', 'duration'],
  wide: ['duration'],
  narrate: ['text', 'say', 'wait', 'duration'],
  caption: ['text', 'duration', 'wait'],
  select: ['target', 'label', 'showMenu', 'occurrence', 'value', 'outcome'],
  upload: ['target', 'file', 'outcome'],
  type: ['target', 'text', 'secret', 'delay'],
  fill: ['target', 'text', 'secret'],
  press: ['key', 'outcome'],
  waitFor: ['target', 'state', 'timeout', 'reload', 'confirms', 'receipt'],
  assert: ['target', 'state', 'timeout', 'reload', 'confirms', 'receipt'],
  reload: [],
  pause: ['duration'],
  manual: ['message'],
  return: [],
};

// Steps another browser can run off camera, for a second person such as a
// test customer who sends the message the recording then answers.
const actorActions = ['navigate', 'click', 'type', 'fill', 'press', 'select', 'upload', 'waitFor', 'assert', 'reload', 'pause'];
const secretName = /^[a-z][a-z0-9-]{1,63}$/;

function actorsBlock(value) {
  const out = new Map();
  if (value === undefined) return out;
  check(value && typeof value === 'object' && !Array.isArray(value), 'actors must be a mapping of names');
  for (const [name, actor] of Object.entries(value)) {
    check(/^[a-z][a-z0-9-]{0,31}$/.test(name), 'actors: ' + name + ' must use a-z, 0-9 and -, and start with a letter');
    fields(actor ?? {}, ['profile', 'visible'], 'actors.' + name);
    const entry = { name, profile: null, visible: false };
    if (actor && 'profile' in actor) {
      string(actor.profile, 'actors.' + name + '.profile');
      const site = new URL(actor.profile);
      check(site.protocol === 'https:' && site.origin === actor.profile,
        'actors.' + name + '.profile must be an exact HTTPS origin, such as https://www.facebook.com');
      entry.profile = site.origin;
    }
    if (actor && 'visible' in actor) {
      check(typeof actor.visible === 'boolean', 'actors.' + name + '.visible must be boolean');
      entry.visible = actor.visible;
    }
    out.set(name, entry);
  }
  return out;
}

function check(ok, message) {
  if (!ok) throw new Error(message);
}

function fields(value, allowed, where) {
  check(value && typeof value === 'object' && !Array.isArray(value), where + ' must be a mapping');
  for (const key of Object.keys(value)) {
    check(allowed.includes(key), where + ': unexpected field ' + key);
  }
}

function string(value, where) {
  check(typeof value === 'string' && value.trim().length, where + ' needs a nonempty string');
}

function integer(value, min, max, where) {
  check(Number.isInteger(value) && value >= min && value <= max,
    where + ' must be an integer from ' + min + ' to ' + max);
}

function target(value, where, allowScope = true) {
  const kinds = ['role', 'label', 'text', 'testId', 'css'];
  fields(value, [...kinds, 'name', ...(allowScope ? ['within'] : [])], where);
  check(kinds.filter(k => k in value).length === 1, where + ' requires one of ' + kinds.join(', '));
  for (const [key, val] of Object.entries(value)) {
    if (key === 'within') target(val, where + '.within', false);
    else string(val, where + '.' + key);
  }
  check(!('name' in value) || 'role' in value, where + '.name requires a role');
}

export const switches = ['embedded', 'zoom', 'voice', 'captions', 'highlights'];

function validatePresentation(value) {
  fields(value, ['title', 'subtitle', 'outro', 'transition'], 'presentation');
  for (const key of ['title', 'subtitle', 'outro']) {
    if (key in value) {
      string(value[key], 'presentation.' + key);
      check(value[key].length <= 70, 'presentation.' + key + ' exceeds 70 characters');
    }
  }
  check(['cut', 'wipe', 'fade'].includes(value.transition ?? 'cut'), 'Expected cut, wipe or fade');
}

export async function loadScenario(file, overrides = {}) {
  const raw = await readFile(file, 'utf8');
  const spec = file.endsWith('.json') ? JSON.parse(raw) : parse(raw, { maxAliasCount: 0 });
  fields(spec, ['name', 'viewport', 'timeout', 'scenes', 'steps', 'presentation', 'brand', 'review', 'actors', ...switches], 'scenario');
  const actors = actorsBlock(spec.actors);
  const review = 'review' in spec ? await loadReview(spec.review, file) : undefined;
  // Profile settings sit between the built-in defaults and the script, so
  // a review script needs no boilerplate but an explicit conflict still fails.
  const required = review?.profile.settings ?? {};
  const brand = await loadBrand(file, spec.brand, overrides.brand);
  if ('presentation' in brand) validatePresentation(brand.presentation);
  if ('presentation' in spec) validatePresentation(spec.presentation);
  const presentation = brand.presentation || spec.presentation ? { ...brand.presentation, ...spec.presentation } : undefined;
  check(!presentation?.subtitle || presentation.title, 'A subtitle requires a title');
  for (const key of ['embedded', 'zoom', 'highlights']) {
    if (key in spec) check(typeof spec[key] === 'boolean', key + ' must be boolean');
  }
  const embedded = overrides.embedded ?? spec.embedded ?? required.embedded ?? Boolean(presentation || spec.brand || overrides.brand);
  const zoom = overrides.zoom ?? spec.zoom ?? required.zoom ?? true;
  const highlights = overrides.highlights ?? spec.highlights ?? required.highlights ?? true;
  if ('voice' in spec && typeof spec.voice !== 'boolean') string(spec.voice, 'voice');
  const voiceName = typeof spec.voice === 'string' && spec.voice !== 'off' ? spec.voice : brand.voice;
  const voiceOn = 'voice' in spec ? spec.voice !== false && spec.voice !== 'off' : required.voice ?? true;
  const voice = (overrides.voice ?? voiceOn) ? voiceName : false;
  if ('captions' in spec) check([true, false, 'burn', 'track', 'off'].includes(spec.captions),
    'captions must be true, false, burn, track or off');
  const captionsOn = 'captions' in spec ? spec.captions !== false && spec.captions !== 'off' : required.captions ?? true;
  const captions = (overrides.captions ?? captionsOn) ? (spec.captions === 'track' ? 'track' : 'burn') : 'off';
  string(spec.name, 'name');
  const viewport = spec.viewport === undefined ? { width: 1280, height: 720 } : spec.viewport;
  fields(viewport, ['width', 'height'], 'viewport');
  for (const key of ['width', 'height']) {
    integer(viewport[key], 240, 3840, 'viewport.' + key);
    check(viewport[key] % 2 === 0, 'H.264 requires even viewport dimensions');
  }
  const timeout = spec.timeout === undefined ? 15000 : spec.timeout;
  integer(timeout, 100, 300000, 'timeout');
  check(('scenes' in spec) !== ('steps' in spec), 'Supply either scenes or steps');
  const scenes = 'steps' in spec ? [{ name: spec.name, steps: spec.steps }] : spec.scenes;
  check(Array.isArray(scenes) && scenes.length, 'Expected at least one scene');
  const base = pathToFileURL(resolve(dirname(file)) + '/');
  let depth = 0;
  const steps = [];
  // An outcome is a step that changes something outside this run, such as
  // a post or a reply. A later assert confirms it. A lock stops a repeat.
  const outcomes = new Map();
  for (const [index, scene] of scenes.entries()) {
    fields(scene, ['name', 'steps', 'shows'], 'scene ' + (index + 1));
    string(scene.name, 'scene name');
    if ('shows' in scene) {
      check(review, scene.name + ': shows requires a review block');
      sceneShows(scene.shows, scene.name + '.shows');
    }
    check(Array.isArray(scene.steps) && scene.steps.length, scene.name + ' needs steps');
    for (const [i, step] of scene.steps.entries()) {
      const where = scene.name + ', step ' + (i + 1);
      const action = step?.action;
      check(typeof action === 'string' && Object.hasOwn(actions, action), where + ': unknown action ' + action);
      fields(step, ['action', ...actions[action], ...(actorActions.includes(action) ? ['actor'] : [])], where);
      if ('actor' in step) {
        check(actors.has(step.actor), where + ': actor ' + step.actor + ' is not listed under actors');
        if (action === 'navigate') {
          check(!['startLink', 'startWhen', 'startTimeout'].some(key => key in step), where + ': an actor navigation cannot start the recording');
          const profile = actors.get(step.actor).profile;
          if (profile) check(new URL(step.url).origin === profile,
            where + ': actor ' + step.actor + ' must stay on ' + profile + ', its signed-in site');
        }
        check(steps.length > 0, where + ': the recording starts with a main-page navigation, not an actor');
        check(!depth, where + ': an actor cannot act while a popup is open');
      }
      if (actions[action].includes('target')) target(step.target, where + '.target');
      if ('state' in step) check(['visible', 'hidden'].includes(step.state), where + ': invalid state');
      // Some apps finish work in the background and never repaint. reload
      // reloads the page between tries until timeout, never past it.
      if ('timeout' in step) integer(step.timeout, 100, 600000, where + '.timeout');
      if ('reload' in step) {
        integer(step.reload, 1000, 60000, where + '.reload');
        check(step.reload < (step.timeout ?? spec.timeout ?? 15000), where + ': reload must be shorter than the step timeout');
      }
      if (action === 'navigate') {
        if ('startLink' in step) {
          check(steps.length === 0 && 'startWhen' in step, where + ': startLink requires startWhen on the first navigation');
          target(step.startLink, where + '.startLink');
        }
        if ('startWhen' in step) {
          check(steps.length === 0, where + ': startWhen is only valid on the first navigation');
          target(step.startWhen, where + '.startWhen');
        }
        if ('startTimeout' in step) {
          check('startWhen' in step, where + ': startTimeout requires startWhen');
          integer(step.startTimeout, 100, 1800000, where + '.startTimeout');
        }
        string(step.url, where + '.url');
        const url = new URL(step.url, base);
        check(['https:', 'http:', 'file:'].includes(url.protocol), where + ': use an HTTP(S) URL or local file');
        step.url = url.href;
      }
      if (action === 'pause') integer(step.duration, 0, 600000, where + '.duration');
      if (action === 'previewSignIn' || action === 'privateSignIn') {
        if (action === 'privateSignIn') {
          target(step.readyWhen, where + '.readyWhen');
          if ('capture' in step) check(['live', 'still'].includes(step.capture), where + ': capture must be live or still');
        }
        string(step.origin, where + '.origin');
        const origin = new URL(step.origin);
        check(origin.protocol === 'https:' && origin.origin === step.origin,
          where + ': supply an exact HTTPS origin without a path or query');
        integer(step.duration ??= 3500, 500, 10000, where + '.duration');
        if ('maskRegion' in step) {
          const rect = step.maskRegion;
          fields(rect, ['x','y','width','height'], where + '.maskRegion');
          for (const key of ['x','y','width','height']) {
            integer(rect[key], key === 'x' || key === 'y' ? 0 : 1, 3840, where + '.maskRegion.' + key);
          }
          check(rect.x + rect.width <= viewport.width && rect.y + rect.height <= viewport.height,
            where + ': maskRegion must fit inside the viewport');
        }
        if ('callbackPath' in step) {
          check(typeof step.callbackPath === 'string' && /^\/[\w/-]+$/.test(step.callbackPath) &&
            !step.callbackPath.includes('//'), where + ': invalid callback path');
        }
        check(index === scenes.length - 1 && i === scene.steps.length - 1 && !depth,
          where + ': ' + action + ' must be the final step in the main page');
      }
      if (action === 'focus' || action === 'wide') {
        integer(step.duration ??= 700, 100, 5000, where + '.duration');
        if ('zoom' in step) check(Number.isFinite(step.zoom) && step.zoom >= 1 && step.zoom <= 3,
          where + ': zoom must be between 1 and 3');
      }
      if (action === 'highlight') {
        if ('label' in step) string(step.label, where + '.label');
        integer(step.duration, 250, 60000, where + '.duration');
      }
      if (action === 'narrate' || action === 'caption') {
        string(step.text, where + '.text');
        if ('say' in step) string(step.say, where + '.say');
        if ('wait' in step) check(typeof step.wait === 'boolean', where + '.wait must be boolean');
        check(step.text.length <= 180 && (step.say?.length ?? 0) <= 180, where + ': split lines longer than 180 characters');
        if (action === 'caption' || 'duration' in step) {
          integer(step.duration, 250, 60000, where + '.duration');
        }
      }
      if (action === 'type' || action === 'fill') {
        // A secret, such as a password, is asked for before the run and typed
        // here. It is never stored in the script, evidence, captions or errors.
        check(('text' in step) !== ('secret' in step), where + ': use text or secret, not both');
        if ('secret' in step) check(typeof step.secret === 'string' && secretName.test(step.secret),
          where + ': secret is a short name, such as rocketease-password (a-z, 0-9 and -)');
        else check(typeof step.text === 'string', where + '.text must be a string');
      }
      if ('delay' in step) integer(step.delay, 0, 1000, where + '.delay');
      if (action === 'press') string(step.key, where + '.key');
      if (action === 'select') {
        string(step.label, where + '.label');
        if ('occurrence' in step) integer(step.occurrence, 1, 10000, where + '.occurrence');
        // value picks one of several options with the same label by its
        // stable value, such as a channel ID. The label is still checked.
        if ('value' in step) {
          string(step.value, where + '.value');
          check(!('occurrence' in step), where + ': use value or occurrence, not both');
        }
        if ('showMenu' in step) check(typeof step.showMenu === 'boolean', where + '.showMenu must be boolean');
      }
      if (action === 'upload') {
        string(step.file, where + '.file');
        step.file = resolve(dirname(file), step.file);
      }
      if (action === 'manual') string(step.message, where + '.message');
      if ('outcome' in step) {
        check(typeof step.outcome === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(step.outcome),
          where + ': outcome must be a short name such as reply-sent (a-z, 0-9 and -)');
        check(!outcomes.has(step.outcome), where + ': outcome ' + step.outcome + ' is named twice');
        outcomes.set(step.outcome, { name: step.outcome, at: where, confirmed: false });
      }
      if ('confirms' in step) {
        check(outcomes.has(step.confirms), where + ': confirms ' + step.confirms + ', but no earlier step has that outcome');
        outcomes.get(step.confirms).confirmed = true;
      }
      if ('receipt' in step) {
        check('confirms' in step, where + ': receipt requires confirms');
        check(step.receipt === 'link', where + ': receipt must be link');
        check((step.state ?? 'visible') === 'visible', where + ': a receipt needs a visible target');
      }
      if ('popup' in step) check(typeof step.popup === 'boolean', where + '.popup must be boolean');
      if (step.popup) depth++;
      if (action === 'return') check(depth-- > 0, where + ': no popup to return from');
      steps.push({ ...step, scene: scene.name, index, number: i + 1 });
    }
  }
  check(steps[0].action === 'navigate', 'Start with a navigate action');
  check(!steps.at(-1).actor, 'End with a main-page step, so the recording ends on camera');
  const used = new Set(steps.filter(s => s.actor).map(s => s.actor));
  for (const name of actors.keys()) check(used.has(name), 'actors.' + name + ' is listed but no step uses it');
  for (const name of used) {
    const first = steps.find(s => s.actor === name);
    check(first.action === 'navigate', first.scene + ', step ' + first.number + ': actor ' + name + ' must navigate first');
  }
  for (const outcome of outcomes.values()) {
    check(outcome.confirmed, outcome.at + ': outcome ' + outcome.name + ' needs a later assert with confirms: ' + outcome.name);
  }
  const stem = basename(file, extname(file));
  const outcomeList = [...outcomes.values()].map(({ name, at }) =>
    ({ name, at, lock: resolve(dirname(file), stem + '.' + name + '.lock') }));
  if (review) {
    const result = assess(review, scenes, { embedded, zoom, highlights, voice, captions });
    Object.assign(review, result);
    if (result.failures) {
      const problems = result.lines.filter(line => line.state === 'fail').map(line => '\n  ✗ ' + line.text).join('');
      throw new Error(review.profile.name + ' profile: ' + result.failures + (result.failures === 1 ? ' problem' : ' problems') + problems);
    }
  }
  const camera = zoom && steps.some(step => ['focus', 'wide'].includes(step.action));
  const compose = embedded || camera || presentation?.title || presentation?.outro ||
    ['fade', 'wipe'].includes(presentation?.transition);
  const source = { file: resolve(file), sha256: createHash('sha256').update(raw).digest('hex') };
  return { name: spec.name, viewport, timeout, voice, captions, embedded, highlights, zoom, brand, review, source,
    outcomes: outcomeList, actors: [...actors.values()],
    secrets: [...new Set(steps.filter(s => s.secret).map(s => s.secret))],
    presentation: compose ? presentation ?? {} : undefined, scenes: scenes.length, steps };
}
