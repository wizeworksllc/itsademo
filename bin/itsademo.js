#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { resolve, basename, extname, join } from 'node:path';
import { mkdir, copyFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { loadScenario, switches } from '../src/scenario.js';
import { PartialRecording, record } from '../src/run.js';
import { login } from '../src/profile.js';
import { formatReview } from '../src/review.js';

const help = `ItsaDemo!  ·  Your app. On cue.

  itsademo init [directory]                Copy a working project
  itsademo login <https://site> [--as name]  Open a dedicated Chrome profile for sign-in, or one for an actor
  itsademo supervise <https://site>        Open standard Chrome with manual capture controls (Windows)
  itsademo validate <file.yaml>            Check a script or batch without opening a browser
  itsademo validate <demo.itsademo.json>   Check a Workspace project for the browser extension
  itsademo record <scenario.yaml>          Record a browser walkthrough
  itsademo batch <batch.yaml> [--live]     Record every scenario in a batch, one after another
  itsademo secret list|set|forget [name]   See, change or remove saved passwords
  itsademo device pair "My computer"       Pair with your workspace at studio.itsademo.app
  itsademo device run|status|unpair        Listen for recordings, check or remove the pairing
  itsademo browser list                    List your browsers and saved website scenarios
  itsademo browser request <browser-id> <scenario-id>@<version>  Ask for a recording in a paired browser
  itsademo redact <movie.mp4> --masks <file.yaml>  Export a silent masked copy
  itsademo join <a.mp4> <b.mp4> [...] -o <out.mp4>  Join clips in order, one chapter per clip

  --out, -o <file.mp4>     Choose a new MP4 filename
  --headed                 Show the browser for manual checkpoints
  --window                 Capture one visible Windows browser window, including its address bar
  --profile                Use the first URL's dedicated Chrome profile
  --brand <file.yaml>      Apply a local brand profile for this run
  --browser <name>         chrome, msedge or chromium
  --[no-]embedded          Show the browser inside a branded frame or use the full video
  --[no-]zoom              Apply scripted camera moves
  --[no-]voice             Generate speech for narration cues
  --[no-]captions          Show or hide narration and standalone captions
  --[no-]highlights        Show or hide callouts and click rings
  --live                   Allow a batch to open live sites
  --help, -h               Show usage

  Each recording gets a .run.json evidence file next to the MP4.`;

async function main() {
  const { values, positionals: [command, file, ...extra] } = parseArgs({
    allowPositionals: true,
    allowNegative: true,
    options: {
      ...Object.fromEntries(switches.map(key => [key, { type: 'boolean' }])),
      out: { type: 'string', short: 'o' }, browser: { type: 'string' },
      headed: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
      profile: { type: 'boolean' }, brand: { type: 'string' },
      window: { type: 'boolean' },
      masks: { type: 'string' },
      live: { type: 'boolean' },
      as: { type: 'string' },
    },
  });
  if (values.help || !command || command === 'help') return console.log(help);
  if (command === 'browser') {
    const { deviceCommand } = await import('../src/device.js');
    if (!Object.keys(values).length) {
      if (file === 'list' && !extra.length) return deviceCommand('browsers');
      const [id, revision] = extra;
      const match = /^([a-f0-9-]{36})@([1-9]\d{0,9})$/.exec(revision);
      if (file === 'request' && extra.length === 2 && /^[a-f0-9-]{36}$/.test(id) && match) {
        return deviceCommand('request', { id, project: match[1], version: Number(match[2]) });
      }
    }
    throw new Error('Use itsademo browser list or itsademo browser request <browser-id> <scenario-id>@<version>.');
  }
  if (command === 'device') {
    if (Object.keys(values).length || extra.length !== (file === 'pair' ? 1 : 0) ||
        !['pair', 'run', 'status', 'unpair'].includes(file)) {
      throw new Error('Use itsademo device pair "My computer", run, status or unpair.');
    }
    const { deviceCommand } = await import('../src/device.js');
    return deviceCommand(file, extra[0]);
  }
  if (command === 'redact') {
    if (!file || !values.masks || extra.length || Object.keys(values).some(key => !['out','masks'].includes(key))) {
      throw new Error('Usage: itsademo redact <movie.mp4> --masks <file.yaml> [-o copy.mp4]');
    }
    const out = resolve(values.out ?? file.replace(/\.mp4$/i, '-masked.mp4'));
    const { redactMovie } = await import('../src/redact.js');
    await redactMovie(file, values.masks, out);
    return console.log('Saved a silent masked copy without separate subtitle tracks. Review before sharing.\n  ' + out);
  }
  if (values.masks !== undefined) throw new Error('--masks requires redact');
  if (command === 'join') {
    if (!file || !extra.length || !values.out || Object.keys(values).some(key => key !== 'out')) {
      throw new Error('Usage: itsademo join <a.mp4> <b.mp4> [...] -o <out.mp4>');
    }
    const { joinMovies } = await import('../src/join.js');
    const result = await joinMovies([file, ...extra], values.out, { onPart: part => {
      const run = part.evidence;
      const note = !run ? 'no run evidence' : !run.matches ? 'changed after recording' :
        run.kind + ' ' + run.status + (run.scenario ? ' · ' + run.scenario : '');
      console.log('  ' + basename(part.file) + '  ' + part.seconds.toFixed(1) + 's  ' + note);
    } });
    const size = result.manifest.output.withinSizeLimit === false ? '\n  Over the review profile size limit.' : '';
    console.log('\n  Joined ' + result.parts.length + ' clips · ' + result.seconds.toFixed(1) + 's\n  ' +
      resolve(values.out) + '\n  ' + result.evidence + size);
    return;
  }
  if (values.live !== undefined && command !== 'batch') throw new Error('--live requires batch');
  if (command === 'batch') {
    if (!file || extra.length || Object.keys(values).some(key => key !== 'live')) {
      throw new Error('Usage: itsademo batch <batch.yaml> [--live]. Put recording settings in the batch file.');
    }
    const { describeBatch, loadBatch, runBatch } = await import('../src/batch.js');
    const batch = await loadBatch(file);
    console.log('\n  ItsaDemo!  /  ' + describeBatch(batch).replaceAll('\n', '\n  '));
    const report = await runBatch(batch, { live: values.live });
    const { complete, partial, failed } = report.counts;
    const skipped = report.counts['not-run'];
    console.log('\n  ' + complete + ' complete · ' + partial + ' partial · ' + failed + ' failed · ' + skipped + ' not run\n  ' + report.reportFile);
    if (complete !== batch.runs.length) process.exitCode = 1;
    return;
  }
  if (command === 'secret') {
    const { forgetSecret, listSecrets, setSecret } = await import('../src/secrets.js');
    const usage = 'Usage: itsademo secret list | itsademo secret set <name> | itsademo secret forget <name>';
    if (Object.keys(values).length || extra.length > 1) throw new Error(usage);
    if (file === 'list' && !extra.length) {
      const names = await listSecrets();
      return console.log(names.length ? names.join('\n') : 'No saved passwords.');
    }
    if (file === 'set' && extra.length === 1) {
      await setSecret(extra[0]);
      return console.log('Saved ' + extra[0] + '.');
    }
    if (file === 'forget' && extra.length === 1) {
      return console.log(await forgetSecret(extra[0]) ? 'Removed ' + extra[0] + '.' : 'No saved ' + extra[0] + '.');
    }
    throw new Error(usage);
  }
  if (command === 'supervise') {
    if (!file || extra.length || Object.keys(values).some(key => key !== 'out')) {
      throw new Error('Usage: itsademo supervise <https://site> [-o clip.mp4]');
    }
    const { supervise } = await import('../src/supervise.js');
    const out = resolve(values.out ?? join('recordings', 'supervised-' + Date.now() + '.mp4'));
    return supervise(file, out);
  }
  if (extra.length || !['init', 'login', 'record', 'validate'].includes(command)) throw new Error(help);
  if (command === 'login') {
    if (!file || Object.keys(values).some(key => key !== 'as')) throw new Error('Usage: itsademo login <https://site> [--as actor]');
    return login(file, values.as);
  }
  if (command !== 'record' && Object.keys(values).some(k => command !== 'validate' || !(switches.includes(k) || k === 'brand'))) {
    throw new Error('Recording flags require record');
  }
  if (command === 'init') {
    const dest = resolve(file ?? 'itsademo-example');
    await mkdir(join(dest, 'examples'), { recursive: true });
    for (const name of ['studio.html', 'onboarding.yaml']) {
      await copyFile(new URL('../examples/' + name, import.meta.url), join(dest, 'examples', name), constants.COPYFILE_EXCL);
    }
    await mkdir(join(dest, 'images'), { recursive: true });
    await mkdir(join(dest, 'brands'), { recursive: true });
    for (const file of ['images/logo-full.png', 'images/logo-mark.png', 'brands/itsademo.yaml']) {
      await copyFile(new URL('../' + file, import.meta.url), join(dest, file), constants.COPYFILE_EXCL);
    }
    console.log('Project created. Run itsademo record "' + join(dest, 'examples', 'onboarding.yaml') + '"');
    return;
  }
  if (!file) throw new Error('Supply a scenario file. See --help.');
  if (command === 'validate') {
    if (file.endsWith('.itsademo.json')) {
      if (Object.keys(values).length) throw new Error('Set presentation options in the Workspace project.');
      const { readFile } = await import('node:fs/promises');
      const { readTabDraft } = await import('../web/public/model.mjs');
      const draft = readTabDraft(JSON.parse(await readFile(file,'utf8')));
      const steps = draft.scenes.flatMap(scene => scene.steps);
      const count = steps.filter(s => s.action === 'signIn').length;
      console.log('Workspace project · ' + steps.length + (steps.length===1?' step':' steps') + ' · ' + count +
        (count===1?' private sign-in':' private sign-ins') + '. Open the project in Workspace and choose Use browser extension. Never put credentials in the project.');
      return;
    }
    const { describeBatch, isBatchFile, loadBatch } = await import('../src/batch.js');
    if (await isBatchFile(file)) {
      if (Object.keys(values).length) throw new Error('Put recording settings for a batch in the batch file');
      const batch = await loadBatch(file);
      console.log(describeBatch(batch));
      for (const run of batch.runs.filter(run => run.spec.review)) {
        console.log(formatReview(run.spec.review).replace(/^Review/, String(run.index).padStart(2, '0') + ' Review'));
      }
      return;
    }
  }
  const spec = await loadScenario(file, values);
  const summary = spec.scenes + (spec.scenes === 1 ? ' scene' : ' scenes') +
    ' · ' + spec.steps.length + (spec.steps.length === 1 ? ' step' : ' steps');
  const settings = 'brand ' + spec.brand.name + ' · ' + switches.map(key => key + ' ' +
    (typeof spec[key] === 'boolean' ? (spec[key] ? 'on' : 'off') : spec[key])).join(' · ');
  if (command === 'validate') {
    console.log('Valid · ' + spec.name + ' · ' + summary + '\n' + settings);
    const { existsSync } = await import('node:fs');
    for (const o of spec.outcomes) {
      console.log('Outcome ' + o.name + ' · ' + o.at + ' · ' + (existsSync(o.lock) ? 'LOCKED, already happened' : 'not yet run'));
    }
    if (spec.review) console.log(formatReview(spec.review));
    return;
  }
  if (values.browser && !['chrome','msedge','chromium'].includes(values.browser)) throw new Error('Unknown browser');
  const stem = basename(file, extname(file));
  const out = resolve(values.out ?? join('recordings', stem + '-' + new Date().toISOString().replaceAll(':', '-') + '.mp4'));
  if (extname(out).toLowerCase() !== '.mp4') throw new Error('Output must end in .mp4');
  console.log('\n  ItsaDemo!  /  ' + spec.name + '\n  ' + settings + '\n');
  let evidence, outcomes = [];
  const duration = await record(spec, out, {
    ...values,
    onEvidence: file => { evidence = file; },
    onOutcomes: list => { outcomes = list; },
    onScene: step => console.log('  Scene ' + String(step.index + 1).padStart(2,'0') + '    ' + step.scene),
  });
  console.log('\n  That’s a wrap!  ' + summary + ' · ' + duration.toFixed(1) + 's\n  ' + out + '\n  ' + evidence);
  for (const o of outcomes) {
    console.log('  Outcome ' + o.name + ': ' + o.state + '. Lock: ' + o.lock);
    if (o.receipt) console.log('    Receipt: ' + (o.receipt.url ?? o.receipt.origin + ' (link kept as SHA-256 ' + o.receipt.sha256.slice(0, 12) + '…)'));
  }
  if (spec.review) console.log('\n' + formatReview(spec.review, '  '));
}

main().catch(err => {
  console.error('ItsaDemo!  ' + err.message);
  if (err.evidence) console.error('  Run evidence: ' + err.evidence);
  for (const o of err.outcomes ?? []) {
    if (o.state === 'unknown') console.error('  Outcome ' + o.name + ' is UNKNOWN. It may have happened. Check the site before any retry.\n    Lock: ' + o.lock);
    else if (o.state === 'confirmed') console.error('  Outcome ' + o.name + ' is confirmed. Do not repeat it.');
  }
  process.exitCode = err instanceof PartialRecording ? 2 : 1;
});
