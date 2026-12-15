import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { open, readFile, stat } from 'node:fs/promises';
import { basename } from 'node:path';

// Run evidence is a small local JSON file next to each take. It records
// what was planned, what ran and what was produced. It never stores typed
// text, URLs beyond their origin, tokens or profile paths.

const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
export const version = pkg.version;

export async function hashFile(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

// Reduce every URL to its origin. Paths often carry workspace or post IDs.
export function scrub(text) {
  return String(text).replace(/\b(https?:\/\/[^\s/?#'"]+)[^\s'"]*/g, '$1');
}

export function evidencePath(output) {
  return output.replace(/\.mp4$/i, '') + '.run.json';
}

async function writeNew(file, data) {
  const handle = await open(file, 'wx');
  try {
    await handle.writeFile(data);
  } finally {
    await handle.close();
  }
}

// A complete run owns <output>.run.json, which preflight reserves. Failed
// and partial runs never claim that name, so a retry can still use it.
export async function writeEvidence(output, manifest) {
  if (manifest.status === 'complete') {
    const file = evidencePath(output);
    await writeNew(file, JSON.stringify(manifest, null, 2) + '\n');
    return file;
  }
  const stamp = manifest.finishedAt.replaceAll(':', '-').replace(/\.\d+Z$/, 'Z');
  const base = output.replace(/\.mp4$/i, '') + '.' + manifest.status + '-' + stamp;
  for (let n = 1; ; n++) {
    const file = base + (n === 1 ? '' : '-' + n) + '.run.json';
    try {
      await writeNew(file, JSON.stringify(manifest, null, 2) + '\n');
      return file;
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
    }
  }
}

export function stepLog(steps) {
  return steps.map(step => ({ scene: step.scene, step: step.number, action: step.action, status: 'not-run' }));
}

export function reviewSummary(review) {
  if (!review) return null;
  return { profile: review.profile.id, name: review.profile.name, checked: review.profile.checked ?? null,
    permissions: review.permissions, consent: review.consent, coverage: review.coverage,
    operatorChecks: review.lines.filter(line => line.state === 'todo').map(line => line.text) };
}

export async function describeOutput(file, seconds, review) {
  const { size } = await stat(file);
  const result = { file: basename(file), bytes: size, sha256: await hashFile(file), seconds: Number(seconds.toFixed(3)) };
  const limit = review?.profile.record.maxMegabytes;
  if (limit) result.withinSizeLimit = size <= limit * 1000 * 1000; // The stricter decimal megabyte.
  return result;
}
