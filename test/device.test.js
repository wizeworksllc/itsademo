import test from 'node:test';
import assert from 'node:assert/strict';
import { deviceCommand } from '../src/device.js';

test('pairing accepts only hosted Studio or an exact loopback preview, with separate credentials', async () => {
  const keys = [];
  const store = { get: async key => { keys.push(key); } };
  const status = origin => deviceCommand('status', null, { origin, store, log() {} });
  for (const origin of ['http://studio.itsademo.app', 'https://studio.itsademo.app:443',
    'https://studio.itsademo.app.other.test', 'https://user@studio.itsademo.app',
    'https://studio.itsademo.app/', 'http://127.0.0.1:99999', 'http://127.0.0.1:0',
    'http://localhost:4175', 'http://127.0.0.1:4175/path']) {
    await assert.rejects(status(origin), /local preview/);
  }
  assert.deepEqual(keys, []);
  await status('https://studio.itsademo.app');
  await status('http://127.0.0.1:4175');
  assert.match(keys[0], /^studio-/);
  assert.match(keys[1], /^preview-/);
});
