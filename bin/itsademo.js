#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { resolve, basename, extname, join } from 'node:path';
import { mkdir, copyFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { loadScenario, switches } from '../src/scenario.js';
import { PartialRecording, record } from '../src/run.js';
import { login } from '../src/profile.js';

const help = `ItsaDemo!  ·  Your app. On cue.

  itsademo init [directory]                Copy a working project
  itsademo login <https://site>            Open a dedicated Chrome profile for sign-in
  itsademo supervise <https://site>        Open standard Chrome with manual capture controls (Windows)
  itsademo validate <scenario.yaml>        Check a YAML or JSON script
  itsademo record <scenario.yaml>          Record a browser walkthrough
  itsademo redact <movie.mp4> --masks <file.yaml>  Export a silent masked copy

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
  --help, -h               Show usage`;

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
    },
  });
  if (values.help || !command || command === 'help') return console.log(help);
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
  if (command === 'supervise') {
    if (!file || extra.length || Object.keys(values).some(key => key !== 'out')) {
      throw new Error('Usage: itsademo supervise <https://site> [-o clip.mp4]');
    }
    const { supervise } = await import('../src/supervise.js');
    const out = resolve(values.out ?? join('recordings', 'supervised-' + Date.now() + '.mp4'));
    return supervise(file, out);
  }
  if (extra.length || !['init', 'login', 'record', 'validate'].includes(command)) throw new Error(help);
  if (command !== 'record' && Object.keys(values).some(k => command !== 'validate' || !(switches.includes(k) || k === 'brand'))) {
    throw new Error('Recording flags require record');
  }
  if (command === 'login') return login(file);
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
  const spec = await loadScenario(file, values);
  const summary = spec.scenes + (spec.scenes === 1 ? ' scene' : ' scenes') +
    ' · ' + spec.steps.length + (spec.steps.length === 1 ? ' step' : ' steps');
  const settings = 'brand ' + spec.brand.name + ' · ' + switches.map(key => key + ' ' +
    (typeof spec[key] === 'boolean' ? (spec[key] ? 'on' : 'off') : spec[key])).join(' · ');
  if (command === 'validate') return console.log('Valid · ' + spec.name + ' · ' + summary + '\n' + settings);
  if (values.browser && !['chrome','msedge','chromium'].includes(values.browser)) throw new Error('Unknown browser');
  const stem = basename(file, extname(file));
  const out = resolve(values.out ?? join('recordings', stem + '-' + new Date().toISOString().replaceAll(':', '-') + '.mp4'));
  if (extname(out).toLowerCase() !== '.mp4') throw new Error('Output must end in .mp4');
  console.log('\n  ItsaDemo!  /  ' + spec.name + '\n  ' + settings + '\n');
  const duration = await record(spec, out, {
    ...values,
    onScene: step => console.log('  Scene ' + String(step.index + 1).padStart(2,'0') + '    ' + step.scene),
  });
  console.log('\n  That’s a wrap!  ' + summary + ' · ' + duration.toFixed(1) + 's\n  ' + out);
}

main().catch(err => {
  console.error('ItsaDemo!  ' + err.message);
  process.exitCode = err instanceof PartialRecording ? 2 : 1;
});
