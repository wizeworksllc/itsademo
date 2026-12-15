import { readFile, readdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

// A submission profile turns a provider's demo-video expectations into
// checks that run before a browser opens. Machine checks cover what the
// scenario can prove. Everything else stays on a printed checklist for the
// operator, because provider policy changes and a profile is not policy.

const builtIn = fileURLToPath(new URL('../profiles/', import.meta.url));
const settingKeys = ['embedded', 'zoom', 'highlights', 'voice', 'captions'];
const ruleKeys = ['consent', 'captionEach', 'assertEach'];
const permission = /^[A-Za-z][\w.:/-]{0,199}$/;

function check(ok, message) {
  if (!ok) throw new Error(message);
}

function fields(value, allowed, where) {
  check(value && typeof value === 'object' && !Array.isArray(value), where + ' must be a mapping');
  for (const key of Object.keys(value)) check(allowed.includes(key), where + ': unexpected field ' + key);
}

function text(value, where) {
  check(typeof value === 'string' && value.trim().length, where + ' needs a nonempty string');
}

function list(value, where, each) {
  check(Array.isArray(value) && value.length, where + ' needs a nonempty list');
  value.forEach((item, i) => each(item, where + '[' + (i + 1) + ']'));
}

export async function builtInProfiles() {
  return (await readdir(builtIn)).filter(name => name.endsWith('.yaml')).map(name => name.slice(0, -5)).sort();
}

export async function loadProfile(name, scenarioFile) {
  text(name, 'review.profile');
  const isBuiltIn = /^[a-z0-9-]+$/.test(name);
  const file = isBuiltIn ? resolve(builtIn, name + '.yaml') : resolve(dirname(scenarioFile), name);
  let raw;
  try {
    raw = await readFile(file, 'utf8');
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    throw new Error('Unknown review profile ' + name +
      (isBuiltIn ? '. Built-in profiles: ' + (await builtInProfiles()).join(', ') : ' (' + file + ')'));
  }
  const profile = parse(raw, { maxAliasCount: 0 });
  const where = 'Profile ' + name;
  fields(profile, ['name', 'provider', 'checked', 'docs', 'settings', 'record', 'rules', 'checklist'], where);
  text(profile.name, where + ' name');
  text(profile.provider, where + ' provider');
  if ('checked' in profile) {
    check(typeof profile.checked === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(profile.checked),
      where + ': checked must be a quoted YYYY-MM-DD date');
  }
  if ('docs' in profile) list(profile.docs, where + ' docs', (url, at) => {
    text(url, at);
    check(new URL(url).protocol === 'https:', at + ' must be an HTTPS link');
  });
  const settings = profile.settings ?? {};
  fields(settings, settingKeys, where + ' settings');
  for (const key of settingKeys) {
    if (key in settings) check(typeof settings[key] === 'boolean', where + ' settings.' + key + ' must be boolean');
  }
  const record = profile.record ?? {};
  fields(record, ['window', 'maxMegabytes'], where + ' record');
  if ('window' in record) check(typeof record.window === 'boolean', where + ' record.window must be boolean');
  if ('maxMegabytes' in record) {
    check(Number.isInteger(record.maxMegabytes) && record.maxMegabytes > 0, where + ' record.maxMegabytes must be a positive integer');
  }
  const rules = profile.rules ?? {};
  fields(rules, ruleKeys, where + ' rules');
  for (const key of ruleKeys) {
    if (key in rules) check(typeof rules[key] === 'boolean', where + ' rules.' + key + ' must be boolean');
  }
  const checklist = profile.checklist ?? [];
  if ('checklist' in profile) list(checklist, where + ' checklist', text);
  return { id: name, file, name: profile.name, provider: profile.provider, checked: profile.checked,
    docs: profile.docs ?? [], settings, record, rules, checklist };
}

// Validate the scenario's own review block. Returns the normalized block
// with its loaded profile so loadScenario can layer the profile settings.
export async function loadReview(value, scenarioFile) {
  fields(value, ['profile', 'permissions', 'consent'], 'review');
  const profile = await loadProfile(value.profile, scenarioFile);
  list(value.permissions, 'review.permissions', (name, at) => {
    check(typeof name === 'string' && permission.test(name), at + ' must be a permission name such as youtube.upload');
  });
  check(new Set(value.permissions).size === value.permissions.length, 'review.permissions lists a name twice');
  const consent = value.consent ?? 'scripted';
  check(['scripted', 'separate'].includes(consent), 'review.consent must be scripted or separate');
  return { profile, permissions: [...value.permissions], consent };
}

export function sceneShows(value, where) {
  list(value, where, (name, at) => check(typeof name === 'string' && permission.test(name), at + ' must be a permission name'));
  check(new Set(value).size === value.length, where + ' lists a permission twice');
  return [...value];
}

const on = value => value ? 'on' : 'off';

// Compare the effective scenario with its profile. Each line is pass, fail
// or todo. Callers throw when any line fails.
export function assess(review, scenes, settings) {
  const { profile, permissions, consent } = review;
  const lines = [];
  const add = (state, line) => lines.push({ state, text: line });
  for (const key of settingKeys) {
    if (!(key in profile.settings)) continue;
    const actual = key === 'voice' ? Boolean(settings.voice) : key === 'captions' ? settings.captions !== 'off' : settings[key];
    add(actual === profile.settings[key] ? 'pass' : 'fail',
      key + ' ' + on(profile.settings[key]) + (actual === profile.settings[key] ? '' : ' (this run has ' + key + ' ' + on(actual) + ')'));
  }
  if (profile.record.window) add('todo', 'Record with --window so the real address bar is visible');
  if (profile.record.maxMegabytes) add('todo', 'Each file must be ' + profile.record.maxMegabytes + ' MB or smaller. Checked after recording');
  if (profile.rules.consent) {
    const scripted = scenes.some(scene => scene.steps.some(step => ['privateSignIn', 'manual'].includes(step.action)));
    if (consent === 'separate') add('todo', 'Consent screen is filmed in a separate supervised take. Keep that take with this video');
    else add(scripted ? 'pass' : 'fail', scripted ? 'Consent checkpoint is in the script'
      : 'Consent: add a privateSignIn or manual step, or set review.consent: separate');
  }
  const coverage = Object.fromEntries(permissions.map(name => [name, []]));
  for (const scene of scenes) {
    for (const name of scene.shows ?? []) {
      if (!(name in coverage)) add('fail', scene.name + ' shows ' + name + ', which is not in review.permissions');
      else coverage[name].push(scene.name);
    }
  }
  for (const name of permissions) {
    const where = scenes.filter(scene => scene.shows?.includes(name));
    if (!where.length) {
      add('fail', name + ': no scene shows it');
      continue;
    }
    const problems = [];
    if (profile.rules.captionEach && settings.captions === 'off') problems.push('captions are off');
    else if (profile.rules.captionEach && !where.some(scene => scene.steps.some(step =>
      ['caption', 'narrate'].includes(step.action) && step.text.includes(name)))) problems.push('no caption names it');
    if (profile.rules.assertEach && !where.some(scene => scene.steps.some(step => step.action === 'assert'))) {
      problems.push('no assert proves the result');
    }
    add(problems.length ? 'fail' : 'pass', name + ': ' + (problems.length ? problems.join(', ') : 'shown in ' + where.map(s => s.name).join(', ')));
  }
  for (const item of profile.checklist) add('todo', item);
  return { lines, coverage, failures: lines.filter(line => line.state === 'fail').length };
}

const marks = { pass: '✓', fail: '✗', todo: '•' };

export function formatReview(review, indent = '') {
  const { profile } = review;
  const head = indent + 'Review · ' + profile.name + (profile.checked ? ' · profile checked ' + profile.checked : '');
  const body = review.lines.map(line => indent + '  ' + marks[line.state] + ' ' + line.text);
  const docs = profile.docs.map(url => indent + '  Source: ' + url);
  return [head, ...body, ...docs].join('\n');
}
