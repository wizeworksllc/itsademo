import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { once } from 'node:events';
import { constants, existsSync } from 'node:fs';
import { mkdir, mkdtemp, copyFile, rm } from 'node:fs/promises';
import { dirname, join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { recorder } from './recorder.js';
import { openChrome, profilePath } from './profile.js';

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

export async function supervise(url, out) {
  profilePath(url);
  if (extname(out).toLowerCase()!=='.mp4' || existsSync(out)) throw Error('Choose a new MP4 filename.');
  if (process.platform!=='win32') throw Error('Supervised capture requires Windows.');
  await mkdir(dirname(out),{recursive:true});
  const tmp=await mkdtemp(join(dirname(out),'.supervised-'));
  let video, control, exit;
  try {
    const exe=await compileController(tmp);
    const chrome=await openChrome(url,['--new-window','--force-device-scale-factor=1','--window-size=1920,1080']);
    await once(chrome,'spawn');
    chrome.unref();
    const movie=join(tmp,'take.mp4');
    video=recorder(movie,{width:1920,height:1080});
    control=spawn(exe,[String(chrome.pid)],{stdio:['ignore','pipe','inherit']});
    exit=once(control,'close');
    console.log('Capture off. Click in dedicated Chrome, then Record on safe screens only.');
    const save=await receiveTake(control.stdout,video);
    const [code]=await exit;
    if (code!==0) throw Error('Controller closed unexpectedly. Close other dedicated Chrome windows before retrying.');
    if (!save) return console.log('No take saved.');
    const seconds=await video.finish();
    await copyFile(movie,out,constants.COPYFILE_EXCL);
    console.log('Saved '+seconds.toFixed(1)+'s. Review for private information before sharing.\n  '+out);
  } finally {
    if (control && control.exitCode===null) control.kill();
    await exit?.catch(()=>{});
    await video?.abort();
    await rm(tmp,{recursive:true,force:true,maxRetries:4});
  }
}
