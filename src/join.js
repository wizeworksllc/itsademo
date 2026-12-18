import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { access, copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { describeOutput, evidencePath, hashFile, version, writeEvidence } from './evidence.js';
import { builtInProfiles, loadProfile } from './review.js';
import { watermarkOverlay } from './watermark.js';

const exec = promisify(execFile);
const ffmpeg = () => process.env.ITSADEMO_FFMPEG || 'ffmpeg';
const ffprobe = () => process.env.ITSADEMO_FFPROBE || 'ffprobe';

async function absent(file, label) {
  await access(file).then(() => { throw new Error(label + ' already exists: ' + file); },
    err => { if (err.code !== 'ENOENT') throw err; });
}

export async function probe(file) {
  const { stdout } = await exec(ffprobe(), ['-v', 'error', '-show_entries',
    'stream=codec_type,width,height,r_frame_rate:stream_side_data=rotation:format=duration', '-of', 'json', file],
  { windowsHide: true }).catch(err => { throw new Error('Cannot read ' + basename(file) + ': ' + (err.stderr || err.message).trim()); });
  const { streams = [], format = {} } = JSON.parse(stdout);
  const video = streams.find(s => s.codec_type === 'video');
  if (!video) throw new Error(basename(file) + ' has no video');
  if (video.side_data_list?.some(item => item.rotation)) throw new Error(basename(file) + ' is rotated. Export it upright first.');
  if (streams.some(s => s.codec_type === 'subtitle')) {
    throw new Error(basename(file) + ' has a caption track. Record it with burned captions to join it.');
  }
  const [num, den] = video.r_frame_rate.split('/').map(Number);
  const seconds = Number(format.duration);
  if (!(seconds > 0)) throw new Error(basename(file) + ' has no duration');
  return { width: video.width, height: video.height, fps: den ? num / den : num, seconds,
    audio: streams.some(s => s.codec_type === 'audio') };
}

// What the part's own recording said about it. A part without evidence,
// or one changed after recording, is reported, not hidden.
async function partEvidence(file, sha256) {
  const path = evidencePath(file);
  const run = await readFile(path, 'utf8').then(JSON.parse, err => {
    if (err.code === 'ENOENT') return null;
    throw new Error('Unreadable evidence ' + basename(path) + ': ' + err.message);
  });
  if (!run) return null;
  return { file: basename(path), kind: run.kind ?? 'run', status: run.status, scenario: run.scenario?.name ?? null,
    review: run.review ? { profile: run.review.profile, permissions: run.review.permissions } : null,
    matches: run.output?.sha256 === sha256 };
}

// One chapter per clip, named after its scenario. Repeated names get the
// clip's file name, so every chapter can be told apart.
export function chapterTitles(parts) {
  const names = parts.map(part => part.evidence?.scenario ?? null);
  return parts.map((part, i) => {
    const stem = basename(part.file, extname(part.file));
    const name = names[i];
    const title = !name ? stem : names.filter(n => n === name).length > 1 ? name + ' · ' + stem : name;
    return title.replace(/[=;#\\\n]/g, ' ');
  });
}

function chapters(parts) {
  let start = 0;
  const lines = [';FFMETADATA1'];
  const titles = chapterTitles(parts);
  for (const [i, part] of parts.entries()) {
    const end = start + Math.round(part.seconds * 1000);
    const title = titles[i];
    lines.push('[CHAPTER]', 'TIMEBASE=1/1000', 'START=' + start, 'END=' + end, 'title=' + title);
    start = end;
  }
  return lines.join('\n') + '\n';
}

export async function joinMovies(inputs, output, { onPart } = {}) {
  if (inputs.length < 2) throw new Error('Join needs at least two clips');
  const files = inputs.map(file => resolve(file));
  output = resolve(output);
  for (const file of [...files, output]) {
    if (extname(file).toLowerCase() !== '.mp4') throw new Error('Join reads and writes MP4 files only: ' + basename(file));
  }
  const names = files.map(file => file.toLowerCase());
  if (new Set(names).size !== names.length) throw new Error('Each clip can appear only once');
  if (names.includes(output.toLowerCase())) throw new Error('The output cannot be one of the clips');
  await absent(output, 'Output');
  await absent(evidencePath(output), 'Run evidence');
  const parts = [];
  for (const file of files) {
    const info = await probe(file);
    const sha256 = await hashFile(file);
    const part = { file, sha256, ...info, evidence: await partEvidence(file, sha256) };
    parts.push(part);
    onPart?.(part);
  }
  const [{ width, height, fps }] = parts;
  const audio = parts.some(part => part.audio);
  const filter = parts.map((part, i) =>
    `[${i}:v]scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,` +
    `setsar=1,fps=${fps},format=yuv420p[v${i}]` + (!audio ? '' : part.audio
      ? `;[${i}:a]aresample=48000,aformat=channel_layouts=stereo[a${i}]`
      : `;anullsrc=r=48000:cl=stereo,atrim=duration=${part.seconds}[a${i}]`)).join(';') +
    ';' + parts.map((_, i) => `[v${i}]` + (audio ? `[a${i}]` : '')).join('') +
    `concat=n=${parts.length}:v=1:a=${audio ? 1 : 0}[v]` + (audio ? '[a]' : '');
  await mkdir(dirname(output), { recursive: true });
  const tmp = await mkdtemp(join(dirname(output), '.itsademo-join-'));
  let created = false;
  try {
    const meta = join(tmp, 'chapters.txt');
    await writeFile(meta, chapters(parts));
    const draft = join(tmp, 'joined.mp4');
    const badge = await watermarkOverlay({ width, height }, tmp);
    await exec(ffmpeg(), ['-v', 'error', '-xerror', '-n', ...files.flatMap(file => ['-i', file]), '-i', meta,
      ...badge.input, '-filter_complex', filter + `;[v][${files.length + 1}:v]${badge.filter}[stamped]`,
      '-map', '[stamped]', ...(audio ? ['-map', '[a]', '-c:a', 'aac', '-b:a', '192k'] : ['-an']),
      '-map_metadata', String(files.length), '-map_chapters', String(files.length),
      '-c:v', 'libx264', '-threads', '4', '-preset', 'veryfast', '-crf', '16', '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart', draft], { windowsHide: true, maxBuffer: 1 << 20 })
      .catch(err => { throw new Error('FFmpeg failed: ' + (err.stderr || err.message).trim()); });
    const seconds = (await probe(draft)).seconds;
    await copyFile(draft, output, constants.COPYFILE_EXCL);
    created = true;
    // Check a size limit only when every part was recorded for the same built-in profile.
    const profiles = new Set(parts.map(part => part.evidence?.review?.profile ?? null));
    const [profile] = profiles;
    const review = profiles.size === 1 && (await builtInProfiles()).includes(profile)
      ? { profile: await loadProfile(profile, output) } : undefined;
    const now = new Date().toISOString();
    const manifest = { itsademo: version, kind: 'join', status: 'complete', startedAt: now, finishedAt: now,
      parts: parts.map((part, i) => ({ index: i + 1, file: basename(part.file), sha256: part.sha256,
        seconds: Number(part.seconds.toFixed(3)), audio: part.audio, width: part.width, height: part.height, evidence: part.evidence })),
      output: await describeOutput(output, seconds, review) };
    return { seconds, parts, evidence: await writeEvidence(output, manifest), manifest };
  } catch (err) {
    if (created) await rm(output, { force: true }).catch(() => {});
    throw err;
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}
