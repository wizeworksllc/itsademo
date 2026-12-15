import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

const builtin = fileURLToPath(new URL('../brands/itsademo.yaml', import.meta.url));
const colors = ['ink', 'accent', 'background', 'highlight'];
const keys = ['name', 'logo', 'mark', 'font', 'voice', 'presentation', ...colors];

function local(base, path, key) {
  if (typeof path !== 'string' || !path.trim() || /^(?:[a-z]+:\/\/|[\\/]{2})/i.test(path)) {
    throw new Error(key + ' requires a local file path');
  }
  return resolve(base, path);
}

export async function loadBrand(scenario, reference, override) {
  const file = override !== undefined ? local(process.cwd(), override, '--brand')
    : reference !== undefined ? local(dirname(scenario), reference, 'brand') : builtin;
  const raw = await readFile(file, 'utf8');
  const data = file.endsWith('.json') ? JSON.parse(raw) : parse(raw, { maxAliasCount: 0 });
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Brand must be a mapping');
  for (const key of Object.keys(data)) {
    if (!keys.includes(key)) throw new Error('Unexpected brand field ' + key);
  }
  if (typeof data.name !== 'string' || !data.name.trim()) throw new Error('Brand needs a name');
  if ('voice' in data && (typeof data.voice !== 'string' || !data.voice.trim())) {
    throw new Error('Brand voice must be a voice name');
  }
  for (const key of colors) {
    if (key in data && (typeof data[key] !== 'string' || !/^#[\da-f]{6}$/i.test(data[key]))) {
      throw new Error('Brand ' + key + ' must be a quoted #RRGGBB color');
    }
  }
  const brand = { ink: '#202124', background: '#ffffff', accent: '#202124', font: 'Montserrat',
    voice: 'af_heart', ...data };
  brand.highlight ??= brand.accent;
  if (!['Montserrat', 'Inter'].includes(brand.font)) throw new Error('Brand font must be Montserrat or Inter');
  brand.logo = local(dirname(file), data.logo, 'Brand logo');
  brand.mark = 'mark' in data ? local(dirname(file), data.mark, 'Brand mark') : brand.logo;
  // Do not let the renderer interpret a profile's assets as remote URLs.
  if (reference !== undefined || override !== undefined) {
    const { loadImage } = await import('@napi-rs/canvas');
    for (const path of new Set([brand.logo, brand.mark])) {
      const bytes = await readFile(path);
      if (!bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) {
        throw new Error('Expected a PNG brand asset at ' + path);
      }
      await loadImage(bytes);
    }
  } else {
    // Unbranded scripts retain their original capture settings.
    delete brand.presentation;
  }
  return brand;
}
