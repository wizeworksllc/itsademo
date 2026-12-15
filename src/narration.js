import { execFile } from 'node:child_process';
import { open, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const rate = 24000;

export async function prepareNarration(spec) {
  const lines = spec.steps.filter(s => s.action === 'narrate');
  const audio = new Map();
  if (spec.voice === false || !lines.length) return audio;
  console.log('  Preparing ' + lines.length + ' voice cues locally · ' + spec.voice);
  const { KokoroTTS } = await import('kokoro-js');
  const model = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', {
    dtype: 'q8', device: 'cpu',
  }).catch(err => {
    throw new Error('Cannot load Kokoro. The first run needs a model download. ' + err.message);
  });
  try {
    if (!Object.hasOwn(model.voices, spec.voice)) throw new Error('Unknown Kokoro voice: ' + spec.voice);
    for (const step of lines) {
      const clip = await model.generate(step.say ?? step.text, { voice: spec.voice });
      if (clip.sampling_rate !== rate || !clip.audio.length) throw new Error('Unexpected speech format');
      const pcm = Buffer.alloc(clip.audio.length * 2);
      for (let i = 0; i < clip.audio.length; i++) {
        pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, clip.audio[i])) * 32767), i * 2);
      }
      audio.set(step, pcm);
    }
  } finally {
    await model.model.dispose();
  }
  return audio;
}

export function timeline(video, audio) {
  const cues = [];
  async function settle() {
    const left = (cues.at(-1)?.end ?? 0) - video.time();
    if (left > 0) await sleep(left);
  }
  async function cue(step) {
    await settle();
    const pcm = audio.get(step);
    // With speech off there is no PCM clock. Allow an explicit hold or
    // estimate reading time so silent captions and actions stay in sync.
    const duration = pcm ? Math.ceil(pcm.length * 500 / rate)
      : step.duration ?? Math.max(1500, Math.ceil(step.text.trim().length * 1000 / 16));
    const start = video.time();
    cues.push({ start, end: start + duration, text: step.text, pcm });
    if (step.wait !== false) await settle();
  }
  return { cues, cue, settle };
}

function stamp(ms) {
  const pad = n => String(Math.floor(n)).padStart(2, '0');
  return pad(ms / 3600000) + ':' + pad(ms / 60000 % 60) + ':' + pad(ms / 1000 % 60) +
    ',' + String(ms % 1000).padStart(3, '0');
}

export function subtitles(cues) {
  return cues.map(({ start, end, text }, i) => {
    const lines = [];
    let rest = text.trim().replace(/\s+/g, ' ');
    while (rest.length > 48) {
      const midpoint = rest.length / Math.ceil(rest.length / 48);
      const breaks = [...rest.matchAll(/ /g)].map(m => m.index).filter(x => x <= 48);
      const cut = breaks.sort((a,b) => Math.abs(a-midpoint) - Math.abs(b-midpoint))[0] ?? 48;
      lines.push(rest.slice(0, cut));
      rest = rest.slice(cut).trimStart();
    }
    lines.push(rest);
    return [i + 1, stamp(start) + ' --> ' + stamp(end), ...lines, ''].join('\n');
  }).join('\n');
}

// Write clips at their measured capture offsets. Holes in the PCM file are silence.
export async function render(tmp, draft, duration, cues, captions) {
  if (!cues.length || (captions === 'off' && !cues.some(c => c.pcm))) return draft;
  const args = ['-hide_banner', '-loglevel', 'error', '-n', '-i', draft];
  const spoken = cues.filter(cue => cue.pcm);
  if (spoken.length) {
    const handle = await open(join(tmp, 'voice.pcm'), 'wx');
    try {
      for (const { start, pcm } of spoken) {
        await handle.write(pcm, 0, pcm.length, start * rate / 1000 * 2);
      }
    } finally {
      await handle.close();
    }
    args.push('-f', 's16le', '-ar', String(rate), '-ac', '1', '-i', 'voice.pcm');
  }
  if (captions !== 'off') {
    await writeFile(join(tmp, 'captions.srt'), subtitles(cues));
    if (captions === 'track') {
      args.push('-i', 'captions.srt', '-c:s', 'mov_text', '-disposition:s:0', 'default');
    }
  }
  if (spoken.length) args.push('-af', 'apad', '-c:a', 'aac', '-b:a', '128k', '-t', String(duration));
  if (captions === 'burn') {
    const style = 'FontName=Segoe UI,FontSize=11,Bold=1,BorderStyle=3,Outline=2,' +
      'OutlineColour=&H18191412,Shadow=0,MarginV=13,Alignment=2';
    args.push('-vf', "subtitles=captions.srt:force_style='" + style + "'",
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '15', '-threads', '4', '-pix_fmt', 'yuv420p');
  } else {
    args.push('-c:v', 'copy');
  }
  args.push('-movflags', '+faststart', 'final.mp4');
  await exec(process.env.ITSADEMO_FFMPEG || 'ffmpeg', args, { cwd: tmp, windowsHide: true });
  return join(tmp, 'final.mp4');
}
