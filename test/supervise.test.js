import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { receiveTake, supervise } from '../src/supervise.js';

function packet(n) {
  const length = Buffer.alloc(4);
  length.writeInt32LE(n);
  return length;
}

function fixture() {
  const calls = [];
  return {
    calls,
    check() {},
    async pause() { calls.push('pause'); },
    async still(frame) {
      calls.push('start '+frame.toString());
      return async next => calls.push('frame '+next.toString());
    }
  };
}

test('manual capture starts only on a complete frame, pauses, and requires explicit save', async () => {
  const source = Buffer.concat([packet(3),Buffer.from('one'),packet(3),Buffer.from('two'),
    packet(0),packet(5),Buffer.from('three'),packet(0),packet(-1)]);
  const video = fixture();
  const fragments = Array.from(source,byte => Buffer.from([byte]));
  assert.equal(await receiveTake(Readable.from(fragments),video),true);
  assert.deepEqual(video.calls,['start one','frame two','pause','start three','pause','pause']);
});

test('closing, malformed packets and empty takes cannot commit a supervised output', async () => {
  const input = parts => receiveTake(Readable.from(parts),fixture());
  assert.equal(await input([packet(1),Buffer.from('a')]),false);
  assert.equal(await input([packet(-1)]),false);
  await assert.rejects(input([packet(-2)]),/Invalid/);
  await assert.rejects(input([packet(33*1024*1024)]),/Invalid/);
  await assert.rejects(input([packet(50),Buffer.from('a')]),/Incomplete/);
  await assert.rejects(input([packet(-1),packet(0)]),/Invalid/);
});

test('supervised capture rejects unsafe origins and output paths before launch', async () => {
  await assert.rejects(supervise('http://example.test','test.mp4'),/HTTPS/);
  await assert.rejects(supervise('https://user:pass@example.test','test.mp4'),/credentials/);
  await assert.rejects(supervise('https://example.test','test.txt'),/MP4/);
});
