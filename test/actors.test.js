import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { loadScenario } from '../src/scenario.js';
import { profilePath } from '../src/profile.js';

const exec = promisify(execFile);
const cli = (...args) => exec(process.execPath, [resolve('bin/itsademo.js'), ...args], { timeout: 90000 });

// A tiny app: /send posts a message, /inbox lists them.
async function app(t) {
  const messages = [];
  const server = createServer((req, res) => {
    if (req.method === 'POST') {
      let body = '';
      req.on('data', d => { body += d; });
      req.on('end', () => { messages.push(new URLSearchParams(body).get('text')); res.writeHead(303, { location: '/send' }).end(); });
      return;
    }
    res.setHeader('content-type', 'text/html');
    if (req.url === '/send') return res.end('<form method="post"><label>Message <input name="text"></label><button>Send</button></form>');
    res.end('<h1>Inbox</h1><ul>' + messages.map(m => '<li>' + m.replace(/</g, '&lt;') + '</li>').join('') + '</ul>');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  return 'http://127.0.0.1:' + server.address().port;
}

test('an actor sends a message off camera and the recording sees it arrive', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'itsademo actor '));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const base = await app(t);
  const input = join(dir, 'inbox.json');
  await writeFile(input, JSON.stringify({ name: 'Inbox', timeout: 5000, actors: { fan: {} }, steps: [
    { action: 'navigate', url: base + '/inbox' },
    { action: 'navigate', actor: 'fan', url: base + '/send' },
    { action: 'type', actor: 'fan', target: { label: 'Message' }, text: "It's working." },
    { action: 'click', actor: 'fan', target: { role: 'button', name: 'Send' }, outcome: 'dm-sent' },
    { action: 'assert', target: { text: "It's working." }, reload: 1000, timeout: 4000, confirms: 'dm-sent' },
  ] }));
  const { stdout } = await cli('record', input, '-o', join(dir, 'take.mp4'));
  assert.match(stdout, /Outcome dm-sent: confirmed/);
  const evidence = JSON.parse(await readFile(join(dir, 'take.run.json'), 'utf8'));
  assert.equal(evidence.status, 'complete');
  assert.equal(evidence.outcomes[0].state, 'confirmed');
});

test('actors are checked in the script', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'itsademo actor '));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const bad = async (spec, pattern) => {
    const file = join(dir, 'bad.json');
    await writeFile(file, JSON.stringify({ name: 'Bad', ...spec }));
    await assert.rejects(loadScenario(file), pattern);
  };
  const go = { action: 'navigate', url: 'https://example.com' };
  await bad({ steps: [go, { action: 'click', actor: 'ghost', target: { text: 'x' } }, go] }, /actor ghost is not listed/);
  await bad({ actors: { fan: {} }, steps: [go, go] }, /actors\.fan is listed but no step uses it/);
  await bad({ actors: { fan: {} }, steps: [go, { action: 'click', actor: 'fan', target: { text: 'x' } }, go] }, /must navigate first/);
  await bad({ actors: { fan: { profile: 'https://www.facebook.com' } }, steps: [go, { action: 'navigate', actor: 'fan', url: 'https://evil.example' }, go] }, /must stay on https:\/\/www\.facebook\.com/);
  await bad({ actors: { fan: {} }, steps: [go, { ...go, actor: 'fan' }] }, /End with a main-page step/);
  await bad({ actors: { fan: {} }, steps: [go, { ...go, actor: 'fan' }, { action: 'highlight', actor: 'fan', target: { text: 'x' }, duration: 500 }, go] }, /unexpected field actor/);
  await bad({ actors: { Fan: {} }, steps: [go] }, /must use a-z/);
});

test('each actor has its own profile, apart from the main one', () => {
  const site = 'https://www.facebook.com';
  assert.notEqual(profilePath(site), profilePath(site, 'fan'));
  assert.notEqual(profilePath(site, 'fan'), profilePath(site, 'buyer'));
  assert.throws(() => profilePath(site, '../x'), /actor name/);
});
