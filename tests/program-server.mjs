import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Own an isolated server; never send control requests to the live desktop brain.
const server = spawn(
  process.execPath,
  [
    fileURLToPath(new URL('../FlyWire/runtime/server.mjs', import.meta.url)),
    '--port=4188',
    '--cpu',
    '--program=none',
    '--no-desktop-pipe'
  ],
  { stdio: ['ignore', 'pipe', 'pipe'] }
);
let diagnostics = '';
server.stderr.on('data', (chunk) => (diagnostics += chunk));
try {
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error('Test server startup timed out')), 15000);
    server.once('error', (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    server.once('exit', () => {
      clearTimeout(timeout);
      reject(Error(diagnostics || 'Test server exited'));
    });
    server.stdout.on('data', (chunk) => {
      if (String(chunk).includes('Viewer:')) {
        clearTimeout(timeout);
        resolve();
      }
    });
  });
  const base = 'http://127.0.0.1:4188';
  const manifest = await fetch(base + '/api/manifest').then((response) => response.json());
  assert.equal(manifest.neurons, 139255);
  assert.equal(manifest.edges, 16847997);
  const badHostStatus = await new Promise((resolve, reject) => {
    const request = http.get(
      base + '/api/state',
      { headers: { Host: 'evil.example' } },
      (response) => {
        response.resume();
        resolve(response.statusCode);
      }
    );
    request.on('error', reject);
  });
  assert.equal(badHostStatus, 403);
  assert.equal(
    (await fetch(base + '/api/state', { headers: { Origin: 'https://evil.example' } })).status,
    403
  );
  assert.equal(
    (
      await fetch(base + '/api/pause', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{"paused":true}'
      })
    ).status,
    403
  );
  assert.equal(
    (
      await fetch(base + '/api/stimulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-FlyWire-Control': '1' },
        body: '{"index":-1}'
      })
    ).status,
    400
  );
  assert.equal((await fetch(base + '/FlyWire/raw/neuron_annotations_v2.1.0.tsv')).status, 404);
  assert.equal((await fetch(base + '/api/activity')).status, 404);
  const spikes = await fetch(base + '/api/spike-times');
  assert.equal(spikes.status, 200);
  assert.equal((await spikes.arrayBuffer()).byteLength, 139255 * Int32Array.BYTES_PER_ELEMENT);
  assert.equal((await fetch(base + '/api/skeleton?index=0')).status, 404);
  const arbor = await fetch(base + '/api/arbor?index=0');
  assert.equal(arbor.status, 200);
  assert.equal(arbor.headers.get('X-Arbor-Format'), 'xyz-normalized-distance-v1');
  const vertices = new Float32Array(await arbor.arrayBuffer());
  assert.ok(vertices.length > 0);
  assert.equal(vertices.length % 8, 0);
  for (let i = 3; i < vertices.length; i += 4) assert.ok(vertices[i] >= 0 && vertices[i] <= 1);
  const state = () => fetch(base + '/api/state').then((response) => response.json());
  const connect = (id, headers = {}) =>
    fetch(base + '/api/program', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-FlyWire-Control': '1', ...headers },
      body: JSON.stringify({ id })
    });
  const input = (program, value) =>
    fetch(base + '/api/input', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-FlyWire-Control': '1' },
      body: JSON.stringify({ program, input: value })
    });
  const initial = await state();
  assert.equal(initial.programId, null);
  assert.equal('desktop' in initial, false);
  assert.equal((await fetch(base + '/pulse-experiment.js')).status, 200);
  const observe = (data, headers = {}) => fetch(base + '/api/stimulate', {
    method:'POST', headers:{'Content-Type':'application/json','X-FlyWire-Control':'1',...headers},
    body:JSON.stringify(data)
  });
  for (const data of [{index:-1,observe:true}, {index:0,strength:6,observe:true}, {index:0,observe:'true'}])
    assert.equal((await observe(data)).status,400);
  assert.equal((await observe({index:0,observe:true},{Origin:'https://evil.example'})).status,403);
  assert.equal((await observe({index:0,observe:true},{'X-FlyWire-Control':''})).status,403);
  assert.equal((await state()).experiment,null,'Rejected observations must not start a recording');
  const pause = paused => fetch(base + '/api/pause', {method:'POST',
    headers:{'Content-Type':'application/json','X-FlyWire-Control':'1'},body:JSON.stringify({paused})});
  await pause(true);
  assert.equal((await observe({index:0,observe:true})).status,400);
  assert.equal((await state()).experiment,null);
  await pause(false);
  assert.equal((await observe({index:0,strength:3,observe:true})).status,200);
  const recorded=(await state()).experiment;
  assert.equal(recorded.index,0);assert.ok(recorded.targets.length<=6);
  for (const route of ['neuron', 'probe', 'arbor', 'contacts']) {
    for (const value of [
      null,
      '',
      ' ',
      '-1',
      '1.5',
      '1e2',
      'NaN',
      'Infinity',
      '139255',
      '9007199254740993'
    ]) {
      const query = value === null ? '' : '?index=' + encodeURIComponent(value);
      assert.equal((await fetch(base + '/api/' + route + query)).status, 400, route + ': ' + value);
    }
  }
  assert.equal((await input('desktop', {})).status, 409);
  assert.equal(
    (await input('desktop', 'ї'.repeat(600))).status,
    413,
    'The limit must count UTF-8 bytes'
  );
  for (const id of ['../desktop', 'unknown', {}, 1]) assert.equal((await connect(id)).status, 400);
  assert.equal((await connect('desktop', { 'X-FlyWire-Control': '' })).status, 403);
  assert.equal((await connect('desktop', { Origin: 'https://evil.example' })).status, 403);
  assert.equal(
    (await state()).programId,
    null,
    'Rejected requests must not connect an application'
  );
  assert.equal((await connect('desktop')).status, 200);
  const active = await state();
  assert.equal(active.programId, 'desktop');
  assert.equal(active.desktop.connected, false);
  assert.equal(
    (await input('other', {})).status,
    409,
    'Inactive programs must not inject sensory data'
  );
  assert.equal(
    (await input('desktop', {})).status,
    400,
    'The application must validate its own input'
  );
  assert.equal(
    (
      await input('desktop', {
        x: 500,
        y: 400,
        cursorX: 0,
        cursorY: 0,
        heading: 0,
        bounds: { left: 0, top: 0, right: 1920, bottom: 1080 },
        retina: Array(144).fill(0.5),
        places: []
      })
    ).status,
    200
  );
  assert.equal((await state()).desktop.connected, true);
  assert.ok(active.tick >= initial.tick, 'Connecting must preserve simulation time');
  assert.equal((await connect(null)).status, 200);
  const detached = await state();
  assert.equal(detached.programId, null);
  assert.equal('action' in detached, false);
  assert.ok(detached.tick >= active.tick, 'Disconnecting must preserve simulation time');
  for (const route of [
    'index.html',
    'app.js',
    'styles.css',
    'brain-view.js',
    'brain-client.js',
    'program-tabs.js',
    'programs/desktop.js',
    'programs/desktop.html'
  ])
    assert.equal((await fetch(base + '/' + route)).status, 200);
  assert.equal(
    (await fetch(base + '/programs/../../FlyWire/runtime/desktop-program.mjs')).status,
    404
  );
  console.log(
    'PASS: isolated program connect/disconnect; core continuity; invalid ID, CSRF, Origin and static-file boundaries.'
  );
} finally {
  if (server.pid && server.exitCode === null && server.signalCode === null) {
    await new Promise((resolve) => {
      server.once('close', resolve);
      server.kill();
    });
  }
}
