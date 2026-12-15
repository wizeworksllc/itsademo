import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { redactMovie } from '../src/redact.js';

const exec = promisify(execFile);

test('redact masks the exact first and last frames, drops audio and protects existing files', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'mask test '));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const movie = join(dir,'take.mp4'), out = join(dir,'take-masked.mp4'), config = join(dir,'boxes.yaml');
  await exec('ffmpeg', ['-v','error','-f','lavfi','-i','color=white:s=96x64:r=30',
    '-f','lavfi','-i','sine=frequency=400','-t','0.2','-c:v','libx264','-c:a','aac',movie]);
  const original = await readFile(movie);
  const sha256 = createHash('sha256').update(original).digest('hex');
  const box = {x:0, y:0, width:32, height:32, color:'#000000'};
  const plan = {width:96, height:64, frames:6, sha256, ranges:[
    {first:0, last:2, boxes:[box, {...box,y:32}]},
    {first:3, last:5, boxes:[{...box,x:64}]},
  ]};
  await writeFile(config, JSON.stringify(plan));
  await exec(process.execPath,['bin/itsademo.js','redact',movie,'--masks',config]);
  const {stdout} = await exec('ffmpeg', ['-v','error','-i',out,'-pix_fmt','gray','-f','rawvideo','-'],{encoding:'buffer'});
  assert.equal(stdout.length,96*64*6);
  for (let i = 0; i < 6; i++) {
    const dark = (x,y) => stdout[i*96*64+y*96+x] < 10;
    assert.equal(dark(16,16), i < 3);
    assert.equal(dark(16,48), i < 3);
    assert.equal(dark(80,16), i >= 3);
    assert.equal(dark(48,16), false);
  }
  const probe = await exec('ffprobe',['-v','error','-show_entries','stream=codec_type','-of','json',out]);
  assert.deepEqual(JSON.parse(probe.stdout).streams, [{codec_type:'video'}]);
  await assert.rejects(redactMovie(movie,config,out), /EEXIST/);
  await assert.rejects(redactMovie(movie,config,movie), /EEXIST/);
  assert.deepEqual(await readFile(movie),original);
  for (const [change,error] of [
    [{sha256:'0'.repeat(64)},/SHA-256 mismatch/],
    [{width:98},/dimensions/],
    [{frames:7},/frame count/],
    [{ranges:[]},/at least one/],
    [{ranges:[{first:0,last:6,boxes:[box]}]},/inside frames/],
    [{ranges:[{first:0,last:5,boxes:[{...box,x:65}]}]},/fit inside/],
    [{ranges:[{first:0,last:5,boxes:[{...box,color:'#ffffff@0'}]}]},/RRGGBB/],
  ]) {
    await writeFile(config, JSON.stringify({...plan,...change}));
    await assert.rejects(redactMovie(movie,config,join(dir,'error.mp4')),error);
  }
  assert.deepEqual((await readdir(dir)).sort(),['boxes.yaml','take-masked.mp4','take.mp4']);
});
