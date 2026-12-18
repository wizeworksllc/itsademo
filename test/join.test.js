import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { chapterTitles, probe } from '../src/join.js';

const exec = promisify(execFile);
const cli = (...args) => exec(process.execPath, [resolve('bin/itsademo.js'), ...args], { timeout: 60000 });
const ffmpeg = (...args) => exec('ffmpeg', ['-v', 'error', '-y', ...args], { windowsHide: true });

async function workspace(t) {
  const dir = await mkdtemp(join(tmpdir(), 'itsademo join '));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('join scales clips to the first, keeps sound, adds chapters and links each part’s evidence', async t => {
  const dir = await workspace(t);
  const a = join(dir, 'a.mp4'), b = join(dir, 'b.mp4'), out = join(dir, 'out', 'both.mp4');
  await ffmpeg('-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=1.5', '-pix_fmt', 'yuv420p', a);
  await ffmpeg('-f', 'lavfi', '-i', 'testsrc2=s=320x240:r=25:d=1', '-f', 'lavfi', '-i', 'sine=d=1',
    '-shortest', '-pix_fmt', 'yuv420p', b);
  // A recorded part: its evidence names the scenario and matches the file.
  const { stdout: sum } = await exec(process.execPath, ['-e',
    `const c=require('crypto'),f=require('fs');process.stdout.write(c.createHash('sha256').update(f.readFileSync(process.argv[1])).digest('hex'))`, a]);
  await writeFile(join(dir, 'a.run.json'), JSON.stringify({ kind: 'run', status: 'complete', scenario: { name: 'Part A' },
    review: null, output: { sha256: sum } }));
  const { stdout } = await cli('join', a, b, '-o', out);
  assert.match(stdout, /a\.mp4 {2}1\.5s {2}run complete · Part A/);
  assert.match(stdout, /b\.mp4 {2}1\.0s {2}no run evidence/);
  assert.match(stdout, /Joined 2 clips · 2\.5s/);
  const info = await probe(out);
  assert.deepEqual([info.width, info.height, info.fps, info.audio], [640, 360, 30, true]);
  assert.ok(Math.abs(info.seconds - 2.5) < 0.15);
  // Inspect the badge on both sides of the cut, including the letterboxed clip.
  for (const time of ['0.5','2']) {
    const {stdout: badge} = await exec('ffmpeg', ['-v','error','-ss',time,'-i',out,
      '-vf','crop=66:16:566:336','-frames:v','1','-f','rawvideo','-pix_fmt','rgb24','-'], {encoding:'buffer'});
    assert.ok(badge.filter(v=>v>215).length > 0.5 * 66 * 16 * 3);
    assert.ok(badge.some((r,i)=>i%3===0 && r>150 && r-badge[i+1]>60 && r-badge[i+2]>60));
  }
  const { stdout: meta } = await exec('ffprobe', ['-v', 'error', '-show_chapters', '-of', 'json', out]);
  assert.deepEqual(JSON.parse(meta).chapters.map(c => c.tags.title), ['Part A', 'b']);
  const evidence = JSON.parse(await readFile(join(dir, 'out', 'both.run.json'), 'utf8'));
  assert.equal(evidence.kind, 'join');
  assert.deepEqual(evidence.parts.map(p => [p.file, p.evidence?.matches ?? null]), [['a.mp4', true], ['b.mp4', null]]);
  assert.equal(evidence.output.file, 'both.mp4');
  await assert.rejects(cli('join', a, b, '-o', out), /Output already exists/);
});

test('join refuses bad inputs before writing anything', async t => {
  const dir = await workspace(t);
  const a = join(dir, 'a.mp4'), sub = join(dir, 'sub.mp4');
  await ffmpeg('-f', 'lavfi', '-i', 'testsrc2=s=320x240:r=30:d=1', '-pix_fmt', 'yuv420p', a);
  await writeFile(join(dir, 'cue.srt'), '1\n00:00:00,000 --> 00:00:00,500\nHi\n');
  await ffmpeg('-i', a, '-i', join(dir, 'cue.srt'), '-c', 'copy', '-c:s', 'mov_text', sub);
  await assert.rejects(cli('join', a, '-o', join(dir, 'x.mp4')), /Usage: itsademo join/);
  await assert.rejects(cli('join', a, a, '-o', join(dir, 'x.mp4')), /only once/);
  await assert.rejects(cli('join', a, sub, '-o', join(dir, 'x.mp4')), /caption track/);
  await assert.rejects(cli('join', a, sub, '-o', a), /cannot be one of the clips|already exists/);
  await assert.rejects(cli('join', a, join(dir, 'missing.mp4'), '-o', join(dir, 'x.mp4')), /Cannot read missing\.mp4/);
  assert.deepEqual((await readdir(dir)).sort(), ['a.mp4', 'cue.srt', 'sub.mp4']);
});

test('repeated scenario names in chapters get the clip name', () => {
  const part = (file, scenario) => ({ file, evidence: scenario ? { scenario } : null });
  assert.deepEqual(chapterTitles([part('/x/a-reply.mp4', 'Threads'), part('/x/b.mp4', 'Public'), part('/x/c-hide.mp4', 'Threads'), part('/x/d.mp4')]),
    ['Threads · a-reply', 'Public', 'Threads · c-hide', 'd']);
});
