// Deterministic upload fixture. No browser or provider access.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { once } from 'node:events';
import { pipeline } from 'node:stream/promises';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';

const fps = 30, duration = 12, width = 1920, height = 1080;
const dir = 'recordings/review';
const output = dir + '/youtube-playback-test.mp4';
if (existsSync(output)) throw Error('Test clip already exists. Keep the original at ' + output);
const require = createRequire(import.meta.url);
for (const weight of [500, 700, 800]) {
  GlobalFonts.registerFromPath(require.resolve('@fontsource/inter/files/inter-latin-' + weight + '-normal.woff2'), 'Inter' + weight);
}
const base = createCanvas(width,height), canvas = createCanvas(width,height);
let c = base.getContext('2d');
const paper = '#f6f5f0', ink = '#121619', gray = '#586065', accent = '#d62929';
function rect(x,y,w,h,color) { c.fillStyle = color; c.fillRect(x,y,w,h); }
function label(value,x,y,size,weight=700,color=ink,align='left') {
  c.font = size + 'px Inter' + weight;
  c.textAlign = align;
  c.fillStyle = color;
  c.fillText(value,x,y);
}
const pad = n => String(n).padStart(2,'0');
rect(0,0,width,height,paper);
label('WizeWorks',120,120,44,800);
label('1920 × 1080     /     30 FPS     /     SILENT',1800,118,26,700,gray,'right');
rect(120,162,1680,3,ink);
label('Playback test',112,334,132,800);
label('The dot crosses the center once per second.',120,406,42,500,gray);
const colors = ['#203457','#2954c5','#309ec6','#23aa8e','#fad24f','#ff883d','#e33741','#932c6b'];
colors.forEach((color,i)=>rect(120+210*i,500,210,228,color));
for (let i=0;i<=60;i++) {
  const h = i%5 ? 14 : 34;
  rect(120+28*i-1,750,2,h,ink);
}
rect(957,463,6,37,ink);
rect(957,728,6,72,ink);
rect(120,862,1680,2,'#bbbdbd');
label('ELAPSED',120,958,26,700,gray);
label('FRAME',1400,958,26,700,gray);
label('/   360',1800,958,32,700,gray,'right');
c = canvas.getContext('2d');
async function* frames() {
  for (let i=0;i<duration*fps;i++) {
    c.drawImage(base,0,0);
    // Each half cycle takes one second. The first crossing is frame 15.
    const x = 960-768*Math.cos(Math.PI*i/fps);
    c.beginPath();
    c.arc(x,614,52,0,2*Math.PI);
    c.fillStyle = 'white'; c.fill();
    c.lineWidth = 9; c.strokeStyle = ink; c.stroke();
    label('00:' + pad(Math.floor(i/fps)) + '.' + pad(Math.floor(i%fps*100/fps)),316,966,62,800);
    label(String(i+1).padStart(3,'0'),1662,966,62,800,ink,'right');
    rect(120,857,1680*(i+1)/(duration*fps),10,accent);
    yield canvas.data();
  }
}
await mkdir(dir,{recursive:true});
const ffmpeg=spawn(process.env.ITSADEMO_FFMPEG || 'ffmpeg', [
  '-v','error','-n','-f','rawvideo','-pixel_format','rgba','-video_size','1920x1080',
  '-framerate',String(fps),'-i','pipe:0','-an','-c:v','libx264','-preset','veryfast',
  '-threads','4','-crf','15','-pix_fmt','yuv420p','-movflags','+faststart',output
],{stdio:['pipe','ignore','inherit'],windowsHide:true});
const exit = once(ffmpeg,'close');
await pipeline(frames(),ffmpeg.stdin);
if ((await exit)[0]!==0) throw Error('Test video encoding failed.');
console.log(output);
