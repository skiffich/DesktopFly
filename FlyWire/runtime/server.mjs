import http from 'node:http';
import net from 'node:net';
import { createReadStream, readFileSync, realpathSync, existsSync } from 'node:fs';
import { resolve, dirname, relative, isAbsolute, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Connectome } from './connectome.mjs';
import { Brain } from './brain.mjs';
import { GpuBrain } from './gpu-brain.mjs';
import { DesktopProgram } from './desktop-program.mjs';
import { readArray, readBytes } from './binary.mjs';
import { arborPath, arborLines } from './arbor.mjs';
import { SynapseContacts } from './synapse-contacts.mjs';
const root = realpathSync(resolve(dirname(fileURLToPath(import.meta.url)), '../..'));
export const PIPE = '\\\\.\\pipe\\FlyWireDesktopBrain-v1';
const port = Number(process.argv.find((a) => a.startsWith('--port='))?.split('=')[1] || 4187);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('Invalid port');
const graph = new Connectome(resolve(root, 'FlyWire/derived/brain'));
const brain = process.argv.includes('--cpu') ? new Brain(graph) : new GpuBrain(graph);
if (brain instanceof GpuBrain) await brain.initialize(root);
const programs = new Map([['desktop', () => new DesktopProgram(graph)]]);
const programId = process.argv.find((arg) => arg.startsWith('--program='))?.slice(10) ?? 'desktop';
if (programId !== 'none' && !programs.has(programId)) throw Error('Unknown program');
if (programId !== 'none') brain.connect(programs.get(programId)());
const offline = () => ({
  vx: 0,
  vy: 0,
  heading: 0,
  land: false,
  mode: 'offline',
  brainTick: brain.tick
});
const synapses = new SynapseContacts(resolve(root, 'FlyWire/derived/brain'), graph.n);
let skeletonOffsets = null;
let lastTick = performance.now(),
  steps = 0,
  lag = 0;
let stepping = false;
const timer = setInterval(async () => {
  if (stepping) return;
  stepping = true;
  try {
    const now = performance.now();
    let due = Math.min(5, Math.floor((now - lastTick) / 10));
    if (now - lastTick > 60) {
      lag++;
      lastTick = now - 50;
    }
    while (due-- > 0) {
      await brain.step(now);
      lastTick += 10;
      steps++;
    }
  } catch (error) {
    brain.paused = true;
    brain.program?.stop(brain.tick, 'GPU engine unavailable');
    brain.compute = {...brain.compute,error:error.message};
    clearInterval(timer);
    console.error(error.message);
  } finally { stepping = false; }
}, 5);
const peers = new Set();
const pipe = net.createServer((socket) => {
  if (peers.size >= 2) {
    socket.destroy();
    return;
  }
  peers.add(socket);
  socket.setTimeout(10000);
  socket.on('timeout', () => socket.destroy());
  let buffer = '';
  socket.setEncoding('utf8');
  socket.on('data', (chunk) => {
    buffer += chunk;
    if (buffer.length > 32768) {
      socket.destroy();
      return;
    }
    let newline;
    while ((newline = buffer.indexOf('\n')) >= 0) {
      const message = buffer.slice(0, newline);
      buffer = buffer.slice(newline + 1);
      try {
        const data = JSON.parse(message);
        if (brain.program?.id === 'desktop') brain.sense(data);
        if (socket.writableLength > 32768) {
          socket.destroy();
          return;
        }
        socket.write(
          JSON.stringify(brain.program?.id === 'desktop' ? brain.program.action : offline()) + '\n'
        );
      } catch {
        socket.destroy();
        return;
      }
    }
  });
  socket.on('error', () => {});
  socket.on('close', () => peers.delete(socket));
});
pipe.on('error', (error) => {
  console.error('Desktop bridge unavailable: ' + error.message);
  shutdown();
  process.exitCode = 1;
});
if (!process.argv.includes('--no-desktop-pipe')) pipe.listen(PIPE);
function send(res, status, data, type = 'application/json') {
  res.writeHead(status, { 'Content-Type': type });
  res.end(type === 'application/json' ? JSON.stringify(data) : data);
}
function safeFile(path) {
  const actual = realpathSync(path),
    rel = relative(root, actual);
  if (rel.startsWith('..') || isAbsolute(rel)) throw Error('Path outside project');
  return actual;
}
function neuronIndex(url) {
  const value = url.searchParams.get('index'),
    index = Number(value);
  if (value === null || !/^\d+$/.test(value) || index >= graph.n)
    throw Error('Invalid neuron index');
  return index;
}
const allowedHosts = new Set(['127.0.0.1:' + port, 'localhost:' + port]);
const allowedOrigins = new Set([...allowedHosts].map((host) => 'http://' + host));
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.bin': 'application/octet-stream'
};
const viewerFiles = [
  'index.html',
  'styles.css',
  'app.js',
  'brain-client.js',
  'brain-view.js',
  'program-tabs.js',
  'renderer.js',
  'camera.js',
  'contact-layout.js',
  'i18n.js',
  'circuit.js',
  'detail-loader.js',
  'activity-panel.js',
  'pulse-experiment.js',
  'neural-labels.js',
  'programs/desktop.js',
  'programs/desktop.html'
];
const staticPaths = new Map(viewerFiles.map((name) => ['/' + name, 'FlyVisualizer/' + name]));
staticPaths.set('/', 'FlyVisualizer/index.html');
for (const name of ['positions', 'groups', 'morphology', 'morphology-path', 'morphology-index'])
  staticPaths.set(
    '/data/' + name + '.bin',
    'FlyWire/derived/brain/' + (name === 'groups' ? 'groupCodes' : name) + '.bin'
  );
const httpServer = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
  );
  if (
    !allowedHosts.has(req.headers.host) ||
    (req.headers.origin && !allowedOrigins.has(req.headers.origin)) ||
    req.headers['sec-fetch-site'] === 'cross-site'
  ) {
    send(res, 403, { error: 'Local same-origin access only' });
    return;
  }
  let url;
  try {
    url = new URL(req.url, 'http://127.0.0.1:' + port);
  } catch {
    send(res, 400, { error: 'Invalid URL' });
    return;
  }
  try {
    if (req.method === 'POST') {
      if (
        req.headers['content-type'] !== 'application/json' ||
        req.headers['x-flywire-control'] !== '1'
      ) {
        send(res, 403, { error: 'Explicit local control header required' });
        req.resume();
        return;
      }
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 1024) {
          send(res, 413, { error: 'Too large' });
          return;
        }
        chunks.push(chunk);
      }
      let data;
      try {
        data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        send(res, 400, { error: 'Invalid JSON' });
        return;
      }
      await brain.ready;
      if (url.pathname === '/api/program') {
        if (data.id !== null && (typeof data.id !== 'string' || !programs.has(data.id))) {
          send(res, 400, { error: 'Unknown program' });
          return;
        }
        if ((brain.program?.id ?? null) !== data.id)
          brain.connect(data.id === null ? null : programs.get(data.id)());
        send(res, 200, { id: brain.program?.id ?? null });
        return;
      }
      if (url.pathname === '/api/input') {
        if (!brain.program || data.program !== brain.program.id) {
          send(res, 409, { error: 'Program is not connected' });
          return;
        }
        brain.sense(data.input);
        send(res, 200, { ok: true });
        return;
      }
      if (url.pathname === '/api/stimulate') {
        if (data.observe != null && typeof data.observe !== 'boolean') throw Error('Invalid observation flag');
        if (data.observe) send(res, 200, brain.observe(data.index, data.strength ?? 3));
        else {
          brain.stimulus(data.index, data.strength ?? 2);
          send(res, 200, { ok: true });
        }
        return;
      }
      if (url.pathname === '/api/pause' && typeof data.paused === 'boolean') {
        brain.paused = data.paused;
        if (brain.paused) brain.program?.stop(brain.tick);
        send(res, 200, { ok: true });
        return;
      }
      send(res, 404, { error: 'Unknown control' });
      return;
    }
    if (req.method !== 'GET') {
      send(res, 405, { error: 'GET or explicit control POST only' });
      return;
    }
    if (url.pathname === '/api/manifest') {
      const path = resolve(root, 'FlyWire/derived/brain/morphology.json');
      send(res, 200, {
        ...graph.manifest,
        morphology: existsSync(path),
        morphologyInfo: existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null,
        simulationHz: 100
      });
      return;
    }
    if (url.pathname === '/api/state') {
      const state = brain.snapshot();
      send(res, 200, {
        ...state,
        lagEvents: lag,
        steps,
        processMemoryMB: Math.round(process.memoryUsage().rss / 1048576)
      });
      return;
    }
    if (url.pathname === '/api/contacts') {
      const index = neuronIndex(url),
        direction = url.searchParams.get('direction') || 'outgoing',
        limit = url.searchParams.get('limit') ?? '8000';
      if (
        !/^\d+$/.test(limit) ||
        Number(limit) < 1 ||
        Number(limit) > 8000 ||
        !['outgoing', 'incoming'].includes(direction)
      ) {
        send(res, 400, { error: 'Invalid contact request' });
        return;
      }
      if (!synapses.available) {
        send(res, 404, { error: 'Contact import not complete' });
        return;
      }
      send(res, 200, await synapses.neuron(index, direction, Number(limit)));
      return;
    }
    if (url.pathname === '/api/spike-times') {
      send(
        res,
        200,
        Buffer.from(brain.lastSpike.buffer, brain.lastSpike.byteOffset, brain.lastSpike.byteLength),
        'application/octet-stream'
      );
      return;
    }
    if (url.pathname === '/api/probe') {
      const i = neuronIndex(url);
      send(res, 200, brain.probe(i));
      return;
    }
    if (url.pathname === '/api/neuron') {
      const index = neuronIndex(url),
        node = graph.neuron(index);
      for (const edge of [...node.outgoing, ...node.incoming]) {
        const other = graph.nodes[edge.source === index ? edge.target : edge.source];
        edge.otherLabel = other.type || other.id;
      }
      send(res, 200, { ...node, potential: brain.v[index], rate: brain.rates[index] });
      return;
    }
    if (url.pathname === '/api/search') {
      send(res, 200, graph.search(url.searchParams.get('q') || '', url.searchParams.get('group')));
      return;
    }
    if (url.pathname === '/api/arbor') {
      const i = neuronIndex(url);
      if (!skeletonOffsets) {
        const path = resolve(root, 'FlyWire/derived/brain/skeleton-offsets.bin');
        if (!existsSync(path)) {
          send(res, 404, { error: 'Morphology not prepared' });
          return;
        }
        skeletonOffsets = readArray(safeFile(path), Uint32Array);
        if (skeletonOffsets.length !== graph.n * 2) throw Error('Invalid skeleton index');
      }
      const start = skeletonOffsets[i * 2],
        count = skeletonOffsets[i * 2 + 1];
      if (count === 0) {
        send(res, 404, { error: 'No skeleton in this archive' });
        return;
      }
      if (count > 1000000) throw Error('Skeleton exceeds detail limit');
      const records = await readBytes(
        safeFile(resolve(root, 'FlyWire/derived/brain/skeleton-records.bin')),
        start * 16,
        count * 16
      );
      const layout = arborPath(records, graph.nodes[i].position),
        lines = arborLines(layout);
      res.setHeader('X-Arbor-Format', 'xyz-normalized-distance-v1');
      res.setHeader('X-Arbor-Origin', 'nearest-anchor');
      send(res, 200, Buffer.from(lines.buffer), 'application/octet-stream');
      return;
    }
    const mapped = staticPaths.get(url.pathname);
    if (mapped) {
      const path = safeFile(resolve(root, mapped));
      const type = mime[extname(path)] || 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': type });
      const stream = createReadStream(path);
      stream.on('error', () => res.destroy());
      stream.pipe(res);
      return;
    }
    send(res, 404, { error: 'Not found' });
  } catch (error) {
    if (!res.headersSent)
      send(res, error.code === 'ENOENT' ? 404 : 400, { error: 'Request could not be processed' });
    else res.destroy();
  }
});
httpServer.requestTimeout = 10000;
httpServer.headersTimeout = 5000;
httpServer.maxHeadersCount = 30;
httpServer.on('error', (error) => {
  console.error(error.message);
  shutdown();
  process.exitCode = 1;
});
httpServer.listen(port, '127.0.0.1', () =>
  console.log(
    `FlyWire brain: ${graph.n} neurons / ${graph.targets.length} connections. Viewer: http://127.0.0.1:${port}`
  )
);
function shutdown() {
  clearInterval(timer);
  brain.dispose?.();
  for (const socket of peers) socket.destroy();
  if (pipe.listening) pipe.close();
  httpServer.close();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
