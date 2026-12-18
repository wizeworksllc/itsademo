import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { once } from 'node:events';
import { constants, existsSync } from 'node:fs';
import { mkdir, mkdtemp, copyFile, rm } from 'node:fs/promises';
import { dirname, join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { recorder } from './recorder.js';
import { watermarkOverlay } from './watermark.js';
import { openChrome, profilePath } from './profile.js';
import { describeOutput, evidencePath, scrub, version, writeEvidence } from './evidence.js';

export async function compileController(dir) {
  const exe = join(dir, 'Supervised.exe');
  const compiler = join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
  await promisify(execFile)(compiler, ['/nologo','/target:winexe','/r:System.Drawing.dll',
    '/r:System.Windows.Forms.dll','/out:'+exe,fileURLToPath(new URL('Supervised.cs',import.meta.url))],
    { windowsHide:true }).catch(e=>{throw Error(e.stdout || e.message)});
  return exe;
}

// Length-prefixed frames. A pause ends the current clock. EOF alone
// never commits a take, even if the controller or browser crashed.
export async function receiveTake(stream, video) {
  let bytes = Buffer.alloc(0), update, saved = false, frames = 0;
  for await (const chunk of stream) {
    bytes = Buffer.concat([bytes,chunk]);
    while (bytes.length >= 4) {
      const size = bytes.readInt32LE(0);
      if (saved || size < -1 || size > 32*1024*1024) throw Error('Invalid capture stream');
      if (size > 0 && bytes.length < size+4) break;
      video.check();
      if (size <= 0) {
        await video.pause();
        update = undefined;
        saved = size === -1;
      } else {
        const frame = bytes.subarray(4,4+size);
        if (update) await update(frame);
        else update = await video.still(frame);
        frames++;
      }
      bytes = bytes.subarray(4+Math.max(size,0));
    }
  }
  if (bytes.length) throw Error('Incomplete capture stream');
  return saved && frames>0;
}

// The controller reports what the operator did on stderr. Its messages
// are fixed strings, so they are safe to keep as evidence.
export function controllerEvent(line, seconds) {
  const at = Number(seconds.toFixed(3));
  let m;
  if (line === 'Recording started.') return { at, event: 'record' };
  if ((m = /^Capture paused at (\d\d):(\d\d)\. (.*)$/.exec(line))) {
    return { at, event: 'pause', recorded: Number(m[1]) * 60 + Number(m[2]), reason: m[3] };
  }
  if ((m = /^Window changed: (\d+)x(\d+)$/.exec(line))) return { at, event: 'window', width: Number(m[1]), height: Number(m[2]) };
  if (line === 'Waiting for Chrome focus.') return { at, event: 'waiting' };
  return line.trim() ? { at, event: 'note', text: scrub(line.trim()).slice(0, 300) } : null;
}

export async function supervise(url, out, options = {}) {
  profilePath(url);
  const site = new URL(url);
  if (extname(out).toLowerCase()!=='.mp4' || existsSync(out)) throw Error('Choose a new MP4 filename.');
  if (existsSync(evidencePath(out))) throw Error('Run evidence already exists: '+evidencePath(out));
  if (process.platform!=='win32') throw Error('Supervised capture requires Windows.');
  await mkdir(dirname(out),{recursive:true});
  const tmp=await mkdtemp(join(dirname(out),'.supervised-'));
  const began=performance.now();
  const manifest={itsademo:version,kind:'supervised',status:'failed',startedAt:new Date().toISOString(),finishedAt:null,
    origin:site.origin,settings:{browser:'chrome',profile:true,size:{width:1920,height:1080},fps:30},
    events:[],error:null,output:null};
  const finish=async status=>{
    manifest.status=status;manifest.finishedAt=new Date().toISOString();
    const file=await writeEvidence(out,manifest);
    options.onEvidence?.(file,manifest);
    return file;
  };
  let video, control, exit;
  try {
    const exe=await compileController(tmp);
    const chrome=await openChrome(url,['--new-window','--force-device-scale-factor=1','--window-size=1920,1080']);
    await once(chrome,'spawn');
    chrome.unref();
    const movie=join(tmp,'take.mp4');
    const viewport={width:1920,height:1080};
    video=recorder(movie,viewport,false,await watermarkOverlay(viewport,tmp));
    control=spawn(exe,[String(chrome.pid)],{stdio:['ignore','pipe','pipe']});
    exit=once(control,'close');
    createInterface({input:control.stderr}).on('line',line=>{
      process.stderr.write(line+'\n');
      const event=controllerEvent(line,(performance.now()-began)/1000);
      if(event) manifest.events.push(event);
    });
    console.log('Capture off. Click in dedicated Chrome, then Record on safe screens only.');
    const save=await receiveTake(control.stdout,video);
    const [code]=await exit;
    if (code!==0) throw Error('Controller closed unexpectedly. Close other dedicated Chrome windows before retrying.');
    if (!save) {
      const file=await finish('discarded');
      return console.log('No take saved.\n  '+file);
    }
    const seconds=await video.finish();
    await copyFile(movie,out,constants.COPYFILE_EXCL);
    manifest.output=await describeOutput(out,seconds);
    const file=await finish('complete');
    console.log('Saved '+seconds.toFixed(1)+'s. Review for private information before sharing.\n  '+out+'\n  '+file);
  } catch (err) {
    manifest.error=scrub(err.message);
    err.evidence=await finish('failed').catch(()=>undefined);
    throw err;
  } finally {
    if (control && control.exitCode===null) control.kill();
    await exit?.catch(()=>{});
    await video?.abort();
    await rm(tmp,{recursive:true,force:true,maxRetries:4});
  }
}
