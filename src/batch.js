import { access, readFile, mkdir, open } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { parse } from 'yaml';
import { loadScenario, switches } from './scenario.js';
import { PartialRecording, preflight, record } from './run.js';
import { version } from './evidence.js';

// A batch is a list of scenarios recorded one after another. Every entry is
// validated and preflighted before the first browser opens. A batch that
// reaches a live site must be confirmed with --live, because a valid
// scenario can still publish, reply or change an account.

const runFields = ['scenario', 'out', 'brand', 'window', 'profile', 'headed', 'browser', ...switches];

function check(ok, message) {
  if (!ok) throw new Error(message);
}

function fields(value, allowed, where) {
  check(value && typeof value === 'object' && !Array.isArray(value), where + ' must be a mapping');
  for (const key of Object.keys(value)) check(allowed.includes(key), where + ': unexpected field ' + key);
}

export async function isBatchFile(file) {
  const raw = await readFile(file, 'utf8');
  const data = file.endsWith('.json') ? JSON.parse(raw) : parse(raw, { maxAliasCount: 0 });
  return Boolean(data && typeof data === 'object' && 'runs' in data);
}

function isLocal(url) {
  const { protocol, hostname } = new URL(url);
  if (protocol === 'file:') return true;
  return ['localhost', '127.0.0.1', '[::1]'].includes(hostname) ||
    hostname.endsWith('.localhost') || hostname.endsWith('.test');
}

// Origins the scenario navigates to, plus provider origins it may open.
export function liveOrigins(spec) {
  const origins = new Set();
  for (const step of spec.steps) {
    for (const url of [step.url, step.origin]) {
      if (url && !isLocal(url)) origins.add(new URL(url).origin);
    }
  }
  return [...origins];
}

export async function loadBatch(file, stamp = new Date().toISOString().replaceAll(':', '-')) {
  const raw = await readFile(file, 'utf8');
  const data = file.endsWith('.json') ? JSON.parse(raw) : parse(raw, { maxAliasCount: 0 });
  fields(data, ['name', 'out', 'onFailure', 'runs'], 'batch');
  check(typeof data.name === 'string' && data.name.trim(), 'batch name needs a nonempty string');
  const stem = basename(file, extname(file));
  if ('out' in data) check(typeof data.out === 'string' && data.out.trim(), 'batch out needs a folder');
  const out = 'out' in data ? resolve(dirname(file), data.out) : resolve('recordings', stem + '-' + stamp);
  const onFailure = data.onFailure ?? 'stop';
  check(['stop', 'continue'].includes(onFailure), 'onFailure must be stop or continue');
  check(Array.isArray(data.runs) && data.runs.length && data.runs.length <= 200, 'runs needs 1 to 200 entries');
  const problems = [];
  const runs = [];
  const outputs = new Set(), locks = new Set();
  for (const [i, entry] of data.runs.entries()) {
    const where = 'run ' + (i + 1);
    try {
      fields(entry, runFields, where);
      check(typeof entry.scenario === 'string' && entry.scenario.trim(), where + ': scenario needs a file');
      for (const key of ['window', 'profile', 'headed', ...switches]) {
        if (key in entry) check(typeof entry[key] === 'boolean', where + '.' + key + ' must be boolean');
      }
      if ('browser' in entry) check(['chrome', 'msedge', 'chromium'].includes(entry.browser), where + ': unknown browser');
      const scenario = resolve(dirname(file), entry.scenario);
      const name = entry.out ?? basename(scenario, extname(scenario)) + '.mp4';
      check(typeof name === 'string' && extname(name).toLowerCase() === '.mp4', where + ': out must end in .mp4');
      const output = resolve(out, name);
      const inside = relative(out, output);
      check(inside && !inside.startsWith('..' + sep) && inside !== '..' && !isAbsolute(inside), where + ': out must stay inside ' + out);
      check(!outputs.has(output.toLowerCase()), where + ': another run already writes ' + name);
      outputs.add(output.toLowerCase());
      const overrides = Object.fromEntries(switches.filter(key => key in entry).map(key => [key, entry[key]]));
      if (entry.brand) overrides.brand = resolve(dirname(file), entry.brand);
      const spec = await loadScenario(scenario, overrides);
      const options = { window: entry.window, profile: entry.profile, headed: entry.headed, browser: entry.browser };
      await preflight(spec, output, options);
      for (const outcome of spec.outcomes) {
        check(!locks.has(outcome.lock.toLowerCase()), where + ': another run also performs outcome ' + outcome.name + '. An outcome runs once.');
        locks.add(outcome.lock.toLowerCase());
      }
      runs.push({ index: i + 1, scenario, output, options, spec, live: liveOrigins(spec) });
    } catch (err) {
      problems.push(where + ' (' + (entry?.scenario ?? 'no scenario') + '): ' + err.message.replaceAll('\n', '\n    '));
    }
  }
  if (problems.length) throw new Error('Batch ' + data.name + ' has ' + problems.length + ' invalid ' +
    (problems.length === 1 ? 'run' : 'runs') + '. Nothing was recorded.\n  ' + problems.join('\n  '));
  const report = resolve(out, stem + '.batch.json');
  await access(report).then(() => { throw new Error('Batch report already exists: ' + report); },
    err => { if (err.code !== 'ENOENT') throw err; });
  return { name: data.name, file: resolve(file), out, onFailure, runs, report,
    live: [...new Set(runs.flatMap(run => run.live))] };
}

// Never replace a report. If the name was taken during the run, add a suffix.
async function writeReport(file, data) {
  for (let n = 1; ; n++) {
    const name = n === 1 ? file : file.replace(/\.batch\.json$/, '-' + n + '.batch.json');
    try {
      const handle = await open(name, 'wx');
      try {
        await handle.writeFile(JSON.stringify(data, null, 2) + '\n');
      } finally {
        await handle.close();
      }
      return name;
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
    }
  }
}

export async function runBatch(batch, { live = false, log = console.log } = {}) {
  if (batch.live.length && !live) {
    throw new Error('This batch opens live sites: ' + batch.live.join(', ') +
      '\n  A live run can change real accounts. Check every scenario, then run again with --live.');
  }
  await mkdir(batch.out, { recursive: true });
  const startedAt = new Date().toISOString();
  const results = [];
  let stopped = false;
  for (const run of batch.runs) {
    const result = { run: run.index, scenario: run.spec.name, file: relative(batch.out, run.output),
      status: 'not-run', seconds: null, evidence: null, error: null, outcomes: [] };
    results.push(result);
    if (stopped) continue;
    log('\n  Run ' + run.index + '/' + batch.runs.length + '  ·  ' + run.spec.name);
    try {
      const seconds = await record(run.spec, run.output, {
        ...run.options,
        onScene: step => log('    Scene ' + String(step.index + 1).padStart(2, '0') + '  ' + step.scene),
        onEvidence: file => { result.evidence = relative(batch.out, file); },
        onOutcomes: outcomes => { result.outcomes = outcomes.map(o => ({ name: o.name, state: o.state })); },
      });
      Object.assign(result, { status: 'complete', seconds: Number(seconds.toFixed(3)) });
      log('    Done · ' + seconds.toFixed(1) + 's · ' + result.file);
    } catch (err) {
      const partial = err instanceof PartialRecording;
      Object.assign(result, { status: partial ? 'partial' : 'failed', error: err.message });
      log('    ' + (partial ? 'Partial' : 'Failed') + ' · ' + err.message.split('\n')[0]);
      result.outcomes = (err.outcomes ?? []).map(o => ({ name: o.name, state: o.state }));
      const unknown = result.outcomes.filter(o => o.state === 'unknown').map(o => o.name);
      // An outside change that may exist without proof stops the batch,
      // even with onFailure: continue. A person must check it first.
      if (unknown.length) log('    Unknown outcome: ' + unknown.join(', ') + '. Check it before any other run. Batch stopped.');
      if (batch.onFailure === 'stop' || unknown.length) stopped = true;
    }
  }
  const counts = Object.fromEntries(['complete', 'partial', 'failed', 'not-run'].map(state =>
    [state, results.filter(result => result.status === state).length]));
  const report = { itsademo: version, kind: 'batch', name: batch.name, file: batch.file, startedAt,
    finishedAt: new Date().toISOString(), live: batch.live, onFailure: batch.onFailure, counts, runs: results };
  report.reportFile = await writeReport(batch.report, report);
  return report;
}

export function describeBatch(batch) {
  const lines = ['Valid batch · ' + batch.name + ' · ' + batch.runs.length + (batch.runs.length === 1 ? ' run' : ' runs'),
    'Output folder ' + batch.out];
  for (const run of batch.runs) {
    const flags = Object.entries(run.options).filter(([, value]) => value).map(([key, value]) =>
      value === true ? '--' + key : '--' + key + ' ' + value);
    lines.push('  ' + String(run.index).padStart(2, '0') + '  ' + run.spec.name + '  →  ' + relative(batch.out, run.output) +
      (flags.length ? '  (' + flags.join(' ') + ')' : '') + (run.spec.review ? '  · ' + run.spec.review.profile.id + ' profile' : ''));
  }
  lines.push(batch.live.length ? 'Live sites: ' + batch.live.join(', ') + ' · recording needs --live' : 'Local fixtures only');
  return lines.join('\n');
}
