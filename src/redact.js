import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants, createReadStream } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { parse } from 'yaml';
import { watermarkOverlay } from './watermark.js';

const exec = promisify(execFile);

function mapping(value, keys, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(label + ' must be a mapping');
  for (const key of Object.keys(value)) {
    if (!keys.includes(key)) throw new Error(label + ' has an unexpected field ' + key);
  }
}

// Only validated numbers and six-digit colors enter the FFmpeg filter.
// Every mask is opaque. Ranges include both endpoints and start at frame 0.
function filters(plan) {
  mapping(plan, ['width', 'height', 'frames', 'sha256', 'ranges'], 'Mask file');
  const { width, height, frames, ranges } = plan;
  if (![width,height,frames].every(n => Number.isSafeInteger(n) && n > 0)) {
    throw new Error('Mask file requires positive integer width, height and frames');
  }
  if (!Array.isArray(ranges) || !ranges.length) throw new Error('Expected at least one mask range');
  return ranges.flatMap((range, i) => {
    const label = 'Mask range ' + (i + 1);
    mapping(range, ['first', 'last', 'boxes'], label);
    const { first, last, boxes } = range;
    if (![first,last].every(Number.isSafeInteger) || first < 0 || last < first || last >= frames) {
      throw new Error(label + ' must be inside frames 0 through ' + (frames - 1));
    }
    if (!Array.isArray(boxes) || !boxes.length) throw new Error(label + ' needs boxes');
    return boxes.map((box, j) => {
      const name = label + ', box ' + (j + 1);
      mapping(box, ['x', 'y', 'width', 'height', 'color'], name);
      const { x, y, width:w, height:h, color = '#CBD3DE' } = box;
      if (![x,y,w,h].every(Number.isSafeInteger) || x < 0 || y < 0 || w < 1 || h < 1 ||
          x + w > width || y + h > height) throw new Error(name + ' must fit inside the video');
      if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) throw new Error(name + ' needs a #RRGGBB color');
      return `drawbox=x=${x}:y=${y}:w=${w}:h=${h}:color=0x${color.slice(1)}:t=fill:enable='between(n,${first},${last})'`;
    });
  }).join(',');
}

async function verifyMovie(file, plan, inputOptions=[]) {
  const { stdout } = await exec(process.env.ITSADEMO_FFPROBE || 'ffprobe', [
    '-v','error','-select_streams','v:0','-show_entries','stream=width,height,nb_frames:stream_side_data=rotation',
    '-of','json',...inputOptions,file,
  ], { windowsHide:true });
  const stream = JSON.parse(stdout).streams[0];
  if (stream?.width !== plan.width || stream.height !== plan.height || Number(stream.nb_frames) !== plan.frames ||
      stream.side_data_list?.some(item => item.rotation)) {
    throw new Error('Video does not match mask dimensions, orientation or frame count');
  }
}

export async function redactMovie(input, masks, output, {mp4Only=false}={}) {
  const source = resolve(input);
  if (extname(source).toLowerCase() !== '.mp4' || extname(output).toLowerCase() !== '.mp4') {
    throw new Error('Redaction requires MP4 input and output');
  }
  const plan = parse(await readFile(masks, 'utf8'), {maxAliasCount:0});
  const filter = filters(plan);
  if ('sha256' in plan) {
    if (typeof plan.sha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(plan.sha256)) throw new Error('Invalid source SHA-256');
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(source)) hash.update(chunk);
    if (hash.digest('hex') !== plan.sha256.toLowerCase()) throw new Error('Source SHA-256 mismatch. Check the mask file for this take.');
  }
  const inputOptions = mp4Only ? ['-protocol_whitelist','file','-f','mov'] : [];
  await verifyMovie(source, plan, inputOptions);
  await mkdir(dirname(output), {recursive:true});
  const tmp = await mkdtemp(join(dirname(output), '.itsademo-mask-'));
  try {
    const draft = join(tmp, 'masked.mp4');
    const badge = await watermarkOverlay(plan, tmp);
    await exec(process.env.ITSADEMO_FFMPEG || 'ffmpeg', [
      '-v','error','-xerror','-n',...inputOptions,'-i',source,...badge.input,
      '-filter_complex','[0:v:0]'+filter+'[masked];[masked][1:v]'+badge.filter+'[video]',
      '-map','[video]','-map_metadata','-1','-map_chapters','-1',
      '-fps_mode','passthrough','-c:v','libx264','-threads','4','-preset','veryfast',
      '-crf','15','-pix_fmt','yuv420p','-movflags','+faststart',draft,
    ], {windowsHide:true});
    await verifyMovie(draft, plan);
    await copyFile(draft, output, constants.COPYFILE_EXCL);
  } finally {
    await rm(tmp, {recursive:true, force:true});
  }
}
