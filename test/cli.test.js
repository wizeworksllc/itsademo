import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';
import { loadScenario } from '../src/scenario.js';
import { profilePath } from '../src/profile.js';
import { prepareNarration, render, subtitles, timeline } from '../src/narration.js';
import { cropAt, frameTarget, wide } from '../src/camera.js';
import { watermarkLayout } from '../src/watermark.js';
import { previewSignIn } from '../src/signin.js';

const exec = promisify(execFile);
const bin = resolve('bin/itsademo.js');
const cli = (...args) => exec(process.execPath, [bin, ...args], { timeout: 30000 });
async function workspace(t) {
  const dir = await mkdtemp(join(tmpdir(), 'itsademo test '));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('validate checks Studio projects with a private browser checkpoint', async t => {
  const path = join(await workspace(t), 'demo.itsademo.json');
  const project = { name:'Tour', url:'https://example.org/', scenes:[{ name:'Home', steps:[
    { action:'signIn' }, { action:'assert', by:'heading', value:'Dashboard' }
  ] }] };
  await writeFile(path, JSON.stringify(project));
  assert.match((await cli('validate', path)).stdout, /2 steps · 1 private sign-in/);
  project.scenes[0].steps[0].input = 'forbidden';
  await writeFile(path, JSON.stringify(project));
  await assert.rejects(cli('validate', path), /Private sign-in cannot contain/);
});

test('bundled YAML and init resolve paths relative to the script', async t => {
  const dir = await workspace(t);
  await cli('init', dir);
  const path = join(dir, 'examples', 'onboarding.yaml');
  const spec = await loadScenario(path);
  assert.equal(spec.scenes, 4);
  assert.match(spec.steps[0].url, /itsademo%20test%20.*\/examples\/studio.html$/);
  assert.match((await cli('validate', path)).stdout, /14 steps/);
  const brandFile = join(dir, 'brands', 'itsademo.yaml');
  const branded = await loadScenario(path, { brand:brandFile });
  assert.equal(branded.brand.logo, join(dir, 'images', 'logo-full.png'));
  assert.equal(branded.presentation.outro, 'itsademo.app');
  await assert.rejects(cli('init', dir), /EEXIST/);
});

test('switching the brand keeps the script and recording switches independent', async () => {
  const script = 'examples/rocketease-cinematic.yaml';
  const base = await loadScenario(script);
  const branded = await loadScenario(script, { brand:'brands/rocketease.yaml' });
  assert.equal(base.brand.name, 'ItsaDemo!');
  assert.equal(base.voice, 'af_heart');
  assert.equal(base.presentation.outro, 'itsademo.app');
  assert.equal(branded.brand.name, 'RocketEase');
  assert.equal(branded.brand.font, 'Inter');
  assert.equal(branded.voice, 'af_bella');
  assert.equal(branded.presentation.outro, 'rocketease.com');
  assert.equal(branded.presentation.transition, 'wipe', 'explicit scenario settings override brand defaults');
  assert.equal(branded.presentation.subtitle, base.presentation.subtitle);
  assert.deepEqual(branded.steps, base.steps);
  const result = await cli('validate',script,'--brand','brands/rocketease.yaml','--no-voice','--no-embedded');
  assert.match(result.stdout, /brand RocketEase · embedded off · zoom on · voice off/);
});

test('brand validation checks local assets and presentation fields before recording', async t => {
  const dir = await workspace(t);
  const file = join(dir,'profile.json');
  const scenario = join(dir,'demo.yaml');
  await writeFile(scenario, 'name: Test\nbrand: profile.json\nsteps: [{action: navigate, url: demo.html}]');
  const base = { name:'Example', logo:resolve('images/logo-full.png') };
  for (const [extra, error] of [
    [{font:'Unknown'}, /font/],
    [{accent:'red'}, /#RRGGBB/],
    [{logo:'https://example.org/logo.png'}, /local file/],
    [{logo:'missing.png'}, /ENOENT/],
    [{mark:'demo.yaml'}, /PNG/],
    [{presentation:{transition:'swing'}}, /fade/],
    [{colour:'#112233'}, /Unexpected brand field/],
  ]) {
    await writeFile(file,JSON.stringify({...base,...extra}));
    await assert.rejects(loadScenario(scenario),error);
  }
  await writeFile(file,JSON.stringify(base));
  const spec = await loadScenario(scenario);
  assert.equal(spec.brand.mark,base.logo);
  assert.equal(spec.embedded,true);
});

test('Chrome login profiles are dedicated to a single HTTPS origin', async () => {
  const site = 'https://app.rocketease.com';
  const folder = profilePath(site);
  assert.equal(profilePath(site + '/login?next=/'), folder);
  assert.notEqual(profilePath('https://rocketease.com/'), folder);
  assert.notEqual(profilePath(site + ':9443/'), folder);
  assert.throws(() => profilePath('http://example.test/'), /HTTPS/);
  assert.throws(() => profilePath('file:///example'), /HTTPS/);
  assert.throws(() => profilePath('https://user@example.test/'), /credentials/);
  for (const example of ['workspace','capabilities','narrated','cinematic']) {
    const spec = await loadScenario('examples/rocketease-' + example + '.yaml');
    assert.equal(new URL(spec.steps[0].url).origin,site);
  }
});

test('invalid scenarios fail before a browser launches', async t => {
  const dir = await workspace(t);
  const path = join(dir, 'invalid.json');
  const first = { action: 'navigate', url: './index.html' };
  for (const [config, expected] of [
    [{ steps: [] }, /at least|needs steps/],
    [{ steps: [first], scenes: [] }, /either/],
    [{ steps: [first], viewport: {width: 1111, height: 720} }, /even/],
    [{ steps: [{action:'pause',duration:20}] }, /Start with/],
    [{ steps: [first, {action:'return'}] }, /no popup/],
    [{ steps: [first, {action:'previewSignIn',target:{text:'Go'},origin:'https://example.org/login'}] }, /exact HTTPS/],
    [{ steps: [first, {action:'privateSignIn',target:{text:'Go'},origin:'https://example.org',
      readyWhen:{text:'Permissions'},capture:'auto'}] }, /capture must be live or still/],
    [{ steps: [first, {action:'previewSignIn',target:{text:'Go'},origin:'https://example.org'},first] }, /final step/],
    [{ steps: [first, {action:'previewSignIn',target:{text:'Go'},origin:'https://example.org',
      maskRegion:{x:0,y:0,width:1500,height:20}}] }, /fit inside/],
    [{ steps: [first, {action:'click',target:{css:'a',text:'A'}}] }, /requires one/],
    [{ steps: [first, {action:'click',target:{text:'A',within:{}}}] }, /within requires one/],
    [{ steps: [first, {action:'click',target:{text:'A',within:{text:'B',within:{text:'C'}}}}] }, /unexpected field within/],
    [{ steps: [first, {action:'pause',duration:-1}] }, /integer/],
    [{ steps: [first, {action:'click',tagret:{}}] }, /unexpected/],
    [{ steps: [{...first,startTimeout:2500}] }, /requires startWhen/],
    [{ steps: [first, {...first,startWhen:{text:'Hello'}}] }, /first navigation/],
    [{ steps: [first, {action:'select',target:{label:'Range'}}] }, /nonempty/],
    [{ steps: [first, {action:'select',target:{label:'Range'},label:'All',showMenu:'no'}] }, /boolean/],
    [{ steps: [first, {action:'scroll'}] }, /mapping/],
    [{ steps: [first, {action:'narrate',text:'one',wait:1}] }, /boolean/],
    [{ steps: [first, {action:'highlight',target:{text:'two'}}] }, /duration/],
    [{ steps: [first], captions:'maybe' }, /captions/],
    [{ steps: [first], highlights:'yes' }, /boolean/],
    [{ steps: [first], embedded:1 }, /boolean/],
    [{ steps: [first], zoom:2 }, /boolean/],
    [{ steps: [first, {action:'narrate',text:'Hello',duration:0}] }, /duration/],
    [{ steps: [first, {action:'narrate',text:'x'.repeat(181)}] }, /split/],
    [{ steps: [first, {action:'focus',target:{css:'h1'},zoom:4}], presentation:{} }, /zoom/],
    [{ steps: [first], presentation:{transition:'spiral'} }, /fade/],
    [{ steps: [first], presentation:{subtitle:'Demo'} }, /requires a title/],
    [{ steps: [{...first,startLink:{role:'link'}}] }, /requires startWhen/],
    [{ steps: [first, {action:'run'}] }, /unknown action/],
  ]) {
    await writeFile(path, JSON.stringify({name:'Invalid', ...config}));
    await assert.rejects(loadScenario(path), expected);
  }
});

test('YAML switches can be independently overridden for one run', async t => {
  const file = join(await workspace(t), 'settings.yaml');
  await writeFile(file, `name: Settings
embedded: false
zoom: false
voice: false
captions: false
highlights: false
steps:
  - { action: navigate, url: index.html }
  - { action: narrate, text: Hello }
  - { action: caption, text: Goodbye, duration: 500 }
  - { action: focus, target: { text: Widget } }
`);
  const spec = await loadScenario(file);
  assert.equal(spec.presentation, undefined);
  assert.equal((await prepareNarration(spec)).size, 0);
  const cues = timeline({ time: () => 100 }, new Map());
  await cues.cue({...spec.steps[1], wait:false});
  assert.equal(cues.cues[0].end, 1600);
  const enabled = await cli('validate',file,'--voice','--embedded','--zoom','--highlights','--captions');
  assert.match(enabled.stdout,/embedded on · zoom on · voice af_heart · captions burn · highlights on/);
  assert.match((await cli('validate',file)).stdout,/embedded off · zoom off · voice off · captions off · highlights off/);
  const cinematic = await loadScenario('examples/rocketease-cinematic.yaml', {embedded:false,voice:false});
  assert.equal(cinematic.embedded, false);
  assert.equal(cinematic.zoom, true);
  assert.equal(cinematic.presentation.title, 'RocketEase');
  assert.equal(cinematic.captions, 'burn');
  assert.equal(cinematic.highlights, true);
});

test('full-screen zoom and captions work with speech and highlights off', async t => {
  const dir = await workspace(t);
  const file = join(dir, 'switches.json');
  await writeFile(join(dir,'index.html'), '<body style="background:blue;margin:0"><main style="width:50vw;height:50vh;background:green"></main></body>');
  await writeFile(file, JSON.stringify({
    name:'Test',viewport:{width:640,height:360},presentation:{},voice:'unused',timeout:1000,
    steps:[
      {action:'navigate',url:'index.html'},
      {action:'focus',target:{css:'main'},zoom:2,duration:200},
      {action:'narrate',text:'Caption only',duration:700},
      {action:'highlight',target:{text:'Absent'},duration:250},
    ],
  }));
  for (const zoom of [true,false]) {
    const out = join(dir,String(zoom)+'.mp4');
    await cli('record',file,'--no-embedded','--no-voice','--no-highlights',
      zoom ? '--zoom' : '--no-zoom', zoom ? '--captions' : '--no-captions', '-o',out);
    const {stdout: streams} = await exec('ffprobe',['-v','error','-show_entries','stream=codec_type','-of','json',out]);
    assert.deepEqual(JSON.parse(streams).streams.map(s=>s.codec_type),['video']);
    const {stdout: pixels} = await exec('ffmpeg',['-v','error','-ss','0.55','-i',out,'-frames:v','1',
      '-f','rawvideo','-pix_fmt','rgb24','-'],{encoding:'buffer'});
    const rgb = (x,y) => pixels.subarray((640*y+x)*3,(640*y+x)*3+3);
    assert.ok(rgb(5,5)[1] > 100 && rgb(5,5)[0] < 40, 'browser reaches the corner');
    assert.equal(rgb(410,140)[1] > 100,zoom,'zoom reveals more green');
    const badge = watermarkLayout({width:640,height:360});
    assert.equal(pixels.subarray(320*640*3).some((v,i)=>i%3===0 && i/3%640<badge.x && v>180),zoom,'caption text visible only when enabled');
    assert.ok(rgb(badge.x + 3, badge.y + badge.height / 2).every(v => v > 180), 'white watermark background survives both modes');
  }
});

test('camera framing accounts for browser chrome, crop limits and scene resets', () => {
  const viewport = {width:1000,height:500};
  const metrics = {...viewport, left:10, top:90};
  const box = {x:470,y:150,width:40,height:20};
  const to = frameTarget(box, metrics, viewport);
  assert.deepEqual(to, {x:.25,y:.25,size:.5});
  const corner = frameTarget({...box,x:940,y:380},metrics,viewport);
  assert.deepEqual(corner,{x:.5,y:.5,size:.5});
  assert.deepEqual(frameTarget({...box,width:950},metrics,viewport),wide);
  const moves = [{start:100,duration:800,from:wide,to}, {start:1200,duration:0,to:wide}];
  assert.deepEqual(cropAt(moves,0),wide);
  assert.deepEqual(cropAt(moves,500),{x:.125,y:.125,size:.75});
  assert.deepEqual(cropAt(moves,910),to);
  assert.deepEqual(cropAt(moves,1200),wide);
});

test('presentation inserts the title before captions and keeps the final hold', async t => {
  const dir = await workspace(t);
  const input = join(dir, 'presentation.json'), output = join(dir, 'tour.mp4');
  await writeFile(join(dir, 'demo.html'), '<body style="background:blue"><h1>Tour</h1></body>');
  await writeFile(input, JSON.stringify({
    name:'Test', viewport:{width:640,height:360}, captions:'track',
    presentation:{title:'Tour',subtitle:'Test subtitle',outro:'itsademo.app',transition:'wipe'},
    scenes:[
      {name:'Opening',steps:[
        {action:'navigate',url:'demo.html'}, {action:'caption',text:'First cue',duration:600},
        {action:'focus',target:{text:'Tour'},duration:200},
      ]},
      {name:'Closing',steps:[{action:'wide',duration:100}]},
    ],
  }));
  await cli('record',input,'-o',output);
  const {stdout: track} = await exec('ffmpeg',['-v','error','-i',output,'-map','0:s','-f','srt','-']);
  assert.match(track,/00:00:02,4\d\d --> 00:00:03,0\d\d\s+First cue/);
  const {stdout: info} = await exec('ffprobe',['-v','error','-select_streams','v','-show_entries','stream=duration','-of','json',output]);
  assert.ok(Number(JSON.parse(info).streams[0].duration) >= 6.55);
  const {stdout: frame} = await exec('ffmpeg',['-v','error','-ss','2.85','-i',output,'-frames:v','1',
    '-vf','crop=10:10:310:170,scale=1:1','-f','rawvideo','-pix_fmt','rgb24','-'],{encoding:'buffer'});
  assert.ok(frame[2] > 200 && frame[0] < 40, 'page footage must appear inside the frame');
});

test('voice timing uses the captured clock and measured PCM length', async () => {
  const line = {action:'narrate',text:'Open Analytics to compare performance across all channels.',wait:false};
  const track = timeline({ time: () => 59900 },new Map([[line,Buffer.alloc(48000)]]));
  await track.cue(line);
  const srt = subtitles(track.cues);
  assert.match(srt,/00:00:59,900 --> 00:01:00,900/);
  assert.ok(srt.trim().split('\n').at(-1).length > 15);
});

test('branded captions stay below the page and a fade covers the scene change', async t => {
  const { compose } = await import('../src/presentation.js');
  const dir = await workspace(t);
  const draft = join(dir, 'take.mp4');
  await exec('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=blue:size=640x360:rate=30:duration=2',
    '-c:v', 'libx264', draft]);
  const spec = {
    viewport: { width: 640, height: 360 }, captions: 'burn', scenes: 2,
    presentation: { transition: 'fade' },
  };
  const camera = { moves: [], scenes: [
    { index: 0, start: 0, name: 'Start', duration: 0 },
    { index: 1, start: 1000, name: 'Results', duration: 600 },
  ] };
  const result = await compose(dir, draft, spec, camera, [{ start: 0, end: 650, text: 'A readable caption' }]);
  assert.equal(result.offset, 0);
  assert.equal(result.duration, 2);
  const { stdout } = await exec('ffmpeg', ['-v', 'error', '-i', result.file, '-vf',
    "select='eq(n,10)+eq(n,30)+eq(n,50)'", '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'],
    { encoding: 'buffer' });
  const area = 640 * 360;
  const center = i => stdout[i * area + 180 * 640 + 320];
  const footer = i => stdout.subarray(i * area + 336 * 640, (i + 1) * area).filter((_,n)=>n%640<550);
  for (const i of [0,1,2]) {
    const badge = stdout.subarray(i * area + 336 * 640, (i + 1) * area).filter((_,n)=>n%640>=565);
    assert.ok(badge.some(v=>v<120), 'watermark visible before, during and after the fade');
  }
  assert.ok(center(0) < 80 && center(1) > 220 && center(2) < 80);
  assert.ok(footer(0).some(v => v < 120) && footer(2).every(v => v > 160));
});

test('voice and selectable captions are muxed into the MP4 at the cue time', async t => {
  const dir = await workspace(t);
  const draft = join(dir,'take.mp4');
  await exec('ffmpeg',['-v','error','-f','lavfi','-i','color=blue:size=640x360:duration=2','-c:v','libx264',draft]);
  const pcm = Buffer.alloc(48000);
  for(let i = 0; i < 24000; i++) pcm.writeInt16LE(Math.round(9000*Math.sin(i/8)),2*i);
  const output = await render(dir,draft,2,[{start:500,end:1500,text:'Test cue',pcm}],'track');
  const { stdout } = await exec('ffprobe',['-v','error','-show_streams','-of','json',output]);
  assert.deepEqual(JSON.parse(stdout).streams.map(s=>s.codec_name), ['h264','aac','mov_text']);
  const {stdout: srt} = await exec('ffmpeg',['-v','error','-i',output,'-map','0:s','-f','srt','-']);
  assert.match(srt,/00:00:00,500 --> 00:00:01,500/);
  const {stdout: samples} = await exec('ffmpeg',['-v','error','-i',output,'-map','0:a','-f','s16le','-'],{encoding:'buffer'});
  assert.ok(samples.subarray(0,12000).every(byte=>byte === 0));
  assert.ok(samples.subarray(32000,48000).some(byte=>byte !== 0));
});

test('a silent caption is visible only during its cue in burned video', async t => {
  const dir = await workspace(t);
  const draft = join(dir, 'take.mp4');
  await exec('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=black:size=640x360:duration=2', '-c:v', 'libx264', draft]);
  const output = await render(dir, draft, 2, [{ start: 500, end: 1500, text: 'Reporting period' }], 'burn');
  const { stdout } = await exec('ffmpeg', ['-v', 'error', '-i', output, '-vf', 'fps=2,crop=640:90:0:270',
    '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { encoding: 'buffer' });
  const pixels = 640 * 90;
  const visible = [0, 1, 2, 3].map(i => stdout.subarray(i * pixels, (i + 1) * pixels).some(v => v > 180));
  assert.deepEqual(visible, [false, true, true, false]);
});

test('capture starts after the private setup screen and records filter and scroll changes', async t => {
  const dir = await workspace(t);
  const input = join(dir,'tour.json'), output = join(dir,'tour.mp4');
  await writeFile(join(dir,'entry.html'), '<body style="background:red"><a href="./main.html">Workspace</a>');
  await writeFile(join(dir,'main.html'), `<body style="margin:0;background:red">
    <div id="workspace" hidden>
      <div style="height:150vh;background:white">
        <select aria-label="Range" onchange="document.querySelector('h1').hidden=false">
          <option>Last week</option><option>Last month</option>
        </select>
      </div>
      <div style="height:100vh;background:blue;padding-top:20vh"><h1 hidden>Trends</h1></div>
    </div>
    <script>setTimeout(()=>document.getElementById('workspace').hidden=false,800)</script>`);
  await writeFile(input,JSON.stringify({name:'Tour',viewport:{width:640,height:360},steps:[
    {action:'navigate',url:'entry.html',startLink:{role:'link',name:'Workspace'},startWhen:{label:'Range'},startTimeout:5000},
    {action:'highlight',target:{label:'Range'},label:'Reporting period',duration:300},
    {action:'select',target:{label:'Range'},label:'Last month'},
    {action:'scroll',target:{role:'heading',name:'Trends'}},
  ]}));
  await cli('record',input,'--out',output);
  const { stdout } = await exec('ffmpeg',['-v','error','-i',output,'-vf','crop=8:8:500:240,scale=1:1','-f','rawvideo','-pix_fmt','rgb24','-'], { encoding: 'buffer' });
  const blue = stdout.filter((_,i)=> i%3 === 2);
  assert.ok(blue.length > 20 && blue.every(b => b > 200), 'no red setup frames may appear');
  assert.ok(stdout[0] > 200 && stdout.at(-3) < 30, 'scroll from white panel to blue panel');
});

test('duplicate channel labels, local media and a relative captioned output work together', async t => {
  const dir = await workspace(t);
  await writeFile(join(dir,'sample.txt'),'Local test only');
  await writeFile(join(dir,'index.html'), `
    <select aria-label="Channel">
      <option value="one">Page</option><option value="two">Page</option>
    </select>
    <input type="file" hidden onchange="document.querySelector('p').textContent=this.files[0].name">
    <p></p>`);
  const input = join(dir,'channels.json');
  await writeFile(input,JSON.stringify({name:'Routing',timeout:4000,viewport:{width:640,height:360},steps:[
    {action:'navigate',url:'index.html'},
    {action:'select',target:{label:'Channel'},label:'Page',occurrence:2},
    {action:'assert',target:{css:'select:has(option[value=two]:checked)'}},
    {action:'select',target:{label:'Channel'},label:'Page',occurrence:1,showMenu:false},
    {action:'assert',target:{css:'select:has(option[value=one]:checked)'}},
    {action:'upload',target:{css:'input[type=file]'},file:'sample.txt'},
    {action:'assert',target:{text:'sample.txt'}},
    {action:'caption',text:'Media selected',duration:500},
  ]}));
  const {record} = await import('../src/run.js');
  const {relative} = await import('node:path');
  const output = join(dir,'channels.mp4');
  await record(await loadScenario(input),relative(process.cwd(),output));
  assert.ok((await readFile(output)).length > 0);
});

test('select records an open picker, clicks one real option and restores the control', async t => {
  const dir = await workspace(t);
  const input = join(dir, 'dropdown.json'), output = join(dir, 'dropdown.mp4');
  await writeFile(join(dir, 'index.html'), `<!doctype html>
    <style>body { margin:40px; background:white } select { width:180px; font:16px Arial }</style>
    <select aria-label="Range"><option>Week</option><option>Month</option><option>Quarter</option></select>
    <button onclick="if (!document.adoptedStyleSheets.length && !field.matches(':open') &&
      field.value==='Quarter' && changes===1 && picked) this.textContent='Verified'">Check</button>
    <script>
      const field = document.querySelector('select');
      let changes = 0, picked = false;
      field.addEventListener('pointerdown', e => {
        if (e.isTrusted && field.matches(':open') && e.target === field.options[2]) picked = true;
      });
      field.addEventListener('change', () => {
        changes++;
        if (changes === 1 && field.value === 'Quarter') {
          field.value = 'Week';
          setTimeout(() => { field.value = 'Quarter'; }, 300);
        }
      });
    </script>`);
  await writeFile(input, JSON.stringify({name:'Picker',timeout:3000,viewport:{width:640,height:360},steps:[
    {action:'navigate',url:'index.html'},
    {action:'select',target:{label:'Range'},label:'Quarter'},
    {action:'click',target:{role:'button',name:'Check'}},
    {action:'assert',target:{text:'Verified'}},
    {action:'select',target:{label:'Range'},label:'Week',showMenu:false},
    {action:'assert',target:{css:'select:has(option:first-child:checked)'}},
  ]}));
  await cli('record',input,'-o',output);
  // The fixture is white. Only the hovered option produces a large blue patch.
  const {stdout} = await exec('ffmpeg',['-v','error','-i',output,'-vf','crop=180:180:40:68,scale=30:30',
    '-f','rawvideo','-pix_fmt','rgb24','-'],{encoding:'buffer'});
  const hovered = [];
  for (let i = 0; i < stdout.length; i += 2700) {
    let blue = 0;
    for (let j = i; j < i + 2700; j += 3) if (stdout[j+2] - stdout[j] > 100) blue++;
    hovered.push(blue > 50);
  }
  assert.ok(hovered.filter(Boolean).length >= 6, 'the menu highlight must be visible on video');
  assert.ok(!hovered[0] && !hovered.at(-1), 'the menu must open and close');
});

test('failed assertion names its step, removes the draft and protects existing files', async t => {
  const dir = await workspace(t);
  const input = join(dir, 'failure.json'), output = join(dir, 'failure.mp4');
  await writeFile(join(dir,'main.html'), '<h1>Start</h1>');
  await writeFile(input, JSON.stringify({name:'Failure', timeout:1000, steps:[
    {action:'navigate',url:'./main.html'},
    {action:'assert',target:{text:'Never shown'}},
  ]}));
  await assert.rejects(cli('record',input,'-o',output), err =>
    /Failure \/ step 2 \(assert\)/.test(err.stderr) && /Run evidence: .*failure\.failed-.*\.run\.json/.test(err.stderr));
  const files = (await readdir(dir)).sort();
  assert.equal(files.length, 3, 'only the scenario, fixture and failure evidence remain');
  assert.match(files[0], /^failure\.failed-[\dT-]+Z\.run\.json$/);
  const evidence = JSON.parse(await readFile(join(dir, files[0]), 'utf8'));
  assert.equal(evidence.status, 'failed');
  assert.equal(evidence.output, null);
  assert.match(evidence.error, /step 2 \(assert\)/);
  assert.deepEqual(evidence.steps.map(step => step.status), ['done', 'failed']);
  await writeFile(output, 'keep');
  await assert.rejects(cli('record',input,'-o',output), /already exists/);
  assert.equal(await readFile(output,'utf8'), 'keep');
});

test('manual checkpoints require interactive headed mode', async t => {
  const dir = await workspace(t);
  const input = join(dir, 'login.json');
  await writeFile(input, JSON.stringify({name:'Login', steps:[
    {action:'navigate',url:'login.html'},
    {action:'manual',message:'Sign in'},
  ]}));
  await assert.rejects(cli('record',input,'-o',join(dir,'login.mp4')), /require --headed/);
  assert.deepEqual(await readdir(dir), ['login.json']);
});

test('a server error cannot be recorded as a successful walkthrough', async t => {
  const dir = await workspace(t);
  const server = createServer((req,res) => res.writeHead(503, {'Content-Type':'text/html'}).end('Unavailable'));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const input = join(dir,'http.json');
  await writeFile(input,JSON.stringify({name:'Navigate',steps:[
    {action:'navigate',url:'http://127.0.0.1:' + server.address().port},
  ]}));
  await assert.rejects(cli('record',input,'-o',join(dir,'http.mp4')), /HTTP 503/);
  const files = await readdir(dir);
  assert.ok(files.includes('http.json') && files.length === 2 && files.some(f => /^http\.failed-.*\.run\.json$/.test(f)),
    'no movie, only failure evidence');
  const [evidence] = files.filter(f => f.endsWith('.run.json'));
  const text = await readFile(join(dir, evidence), 'utf8');
  assert.match(text, /HTTP 503/);
  assert.doesNotMatch(text, /127\.0\.0\.1:\d+\//, 'evidence keeps origins, not paths');
});

test('sign-in preview follows a redirect or popup and masks the frame before recording', async t => {
  const { chromium } = await import('playwright');
  const { loadImage, createCanvas } = await import('@napi-rs/canvas');
  const browser = await chromium.launch({channel:'chrome',chromiumSandbox:true});
  t.after(() => browser.close());
  const viewport = { width: 640, height: 360 };
  const context = await browser.newContext({viewport});
  // Intercept all requests locally. No live provider or workspace is contacted.
  await context.route('**/*', route => route.fulfill({contentType:'text/html',body:
    route.request().url().startsWith('https://provider.test/')
      ? '<body style="background:lime"><p>Local provider</p></body>'
      : '<a href="https://provider.test/start">Redirect</a><a href="https://provider.test/start" target="_blank">Popup</a>'
  }));
  const { steps } = await loadScenario('examples/rocketease-facebook-preview.yaml');
  assert.equal(steps.at(-1).origin, 'https://www.facebook.com');
  for (const popup of [false,true]) {
    const page = await context.newPage();
    await page.goto('https://workspace.test/');
    const step = {origin:'https://provider.test', duration:500, callbackPath:'/callback',
      maskRegion:{x:80,y:80,width:320,height:200}};
    let paused = false, frame;
    const state = { viewport, handoff:{}, timeout:4000, timeline:{settle:async()=>{}},
      video:{pause:async()=>{paused=true;},still:async(data,child)=>{
        assert.equal(paused,true);
        assert.equal(child,popup);
        frame = data;
      }} };
    await previewSignIn(page,page.getByText(popup ? 'Popup' : 'Redirect'),step,state);
    assert.deepEqual(state.handoff,{});
    const ctx = createCanvas(640,360).getContext('2d');
    ctx.drawImage(await loadImage(frame),0,0);
    assert.ok(ctx.getImageData(100,100,1,1).data[1] < 50, 'code region covered');
    assert.ok(ctx.getImageData(450,100,1,1).data[1] > 230, 'provider remains visible');
  }
});

test('capture follows a real popup, returns to the parent and encodes H.264', async t => {
  const dir = await workspace(t);
  const input = join(dir,'popup.json'), output = join(dir,'popup.mp4');
  await writeFile(join(dir,'main.html'), '<a href="popup.html" target="_blank">Open</a><input aria-label="Name">');
  await writeFile(join(dir,'popup.html'), '<body style="background:red"><button onclick="window.close()">Done</button>');
  await writeFile(input,JSON.stringify({name:'Popup',viewport:{width:640,height:360},timeout:5000,steps:[
    {action:'navigate',url:'main.html'},
    {action:'fill',target:{label:'Name'},text:'Tester'},
    {action:'click',target:{role:'link',name:'Open'},popup:true},
    {action:'assert',target:{role:'button',name:'Done'}},
    {action:'pause',duration:500},
    {action:'click',target:{text:'Done'}},
    {action:'return'},
    {action:'assert',target:{text:'Open'}},
  ]}));
  await cli('record',input,'--out',output);
  const { stdout } = await exec('ffprobe',['-v','error','-show_streams','-of','json',output]);
  const [stream] = JSON.parse(stdout).streams;
  assert.equal(stream.codec_name, 'h264');
  assert.deepEqual([stream.width,stream.height,stream.avg_frame_rate], [640,360,'30/1']);
  assert.ok(Number(stream.duration) >= 1.5);
  const frames = await exec('ffmpeg',['-v','error','-i',output,'-vf','crop=8:8:320:180,scale=1:1','-f','rawvideo','-pix_fmt','rgb24','-'], { encoding: 'buffer' });
  const green = frames.stdout.filter((_,i)=> i%3 === 1);
  assert.ok(green[0] > 220 && green.some(g => g < 30) && green.at(-1) > 220, 'white → red popup → white');
});
