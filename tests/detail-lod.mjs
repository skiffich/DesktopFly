import assert from 'node:assert/strict';
import { BrainRenderer } from '../FlyVisualizer/renderer.js';
import { installDetailLoader } from '../FlyVisualizer/detail-loader.js';
for (const failure of [null, 'compile', 'link']) {
  const shaders = new Set(),
    programs = new Set();
  const gl = {
    createProgram() {
      const program = {};
      programs.add(program);
      return program;
    },
    createShader() {
      const shader = {};
      shaders.add(shader);
      return shader;
    },
    shaderSource() {},
    compileShader() {},
    attachShader() {},
    detachShader() {},
    linkProgram() {},
    getShaderParameter: () => failure !== 'compile',
    getProgramParameter: () => failure !== 'link',
    getShaderInfoLog: () => 'compile failed',
    getProgramInfoLog: () => 'link failed',
    deleteShader: (shader) => shaders.delete(shader),
    deleteProgram: (program) => programs.delete(program)
  };
  const create = () => BrainRenderer.prototype.createProgram.call({ gl }, 'vertex', 'fragment');
  if (failure) assert.throws(create, /failed/);
  else assert.ok(programs.has(create()));
  assert.equal(shaders.size, 0, 'Compiled shaders must be released');
  assert.equal(programs.size, failure ? 0 : 1, 'Failed programs must be released');
}
const view = {
  baseScale: 100,
  scale: 100,
  lodPixels: new Uint8Array(512),
  settings: { mode: 'activity' },
  selected: -1,
  autoArbors: [{ index: 3, loaded: 100 }],
  textureHeight: 1,
  gl: {
    TEXTURE6: 6,
    TEXTURE_2D: 2,
    RED: 1,
    UNSIGNED_BYTE: 1,
    activeTexture() {},
    bindTexture() {},
    texSubImage2D() {}
  }
};
const update = (now) => BrainRenderer.prototype.updateLod.call(view, now);
update(1000);
assert.equal(view.lodPixels[3], 0);
view.scale = 15;
update(200);
const first = view.lodPixels[3];
assert.ok(first > 0 && first < 255);
update(550);
assert.equal(view.lodPixels[3], 255);
view.scale = 30;
update(600);
assert.ok(view.lodPixels[3] > 0 && view.lodPixels[3] < 255);
view.selected = 3;
update(650);
assert.equal(view.lodPixels[3], 0);
view.selected = -1;
view.settings.mode = 'circuit';
update(700);
assert.equal(view.lodPixels[3], 0);
view.settings.mode = 'activity';
view.scale = 100;
update(800);
assert.equal(view.lodPixels[3], 0);
console.log(
  'PASS: continuous zoom LOD, 450 ms load fade, reversible transition, selected-neuron and circuit exclusions.'
);

const vertices = new Float32Array([1, 2, 3, 0, 4, 5, 6, 1]);
assert.throws(() => BrainRenderer.prototype.setSkeleton.call({}, new Float32Array(4)));
const spikeView = {
  n: 30,
  visualNow: 1000,
  lastSeenTick: -1,
  waveStarts: new Float32Array(30).fill(-10000),
  seenSpikes: new Int32Array(30).fill(-100000),
  waveDuration: 1.15,
  uploadWaves() {},
  rebuildFlow() {}
};
const ticks = Int32Array.from({ length: 30 }, (_, age) => 100 - age);
BrainRenderer.prototype.setSpikeTimes.call(spikeView, ticks, { tick: 100, paused: false });
assert.equal(
  spikeView.recentCount,
  Array.from({ length: 30 }, (_, age) => Math.round(255 * Math.exp(-age / 6))).filter(
    (value) => value > 30
  ).length
);

const originalFetch = globalThis.fetch,
  pendingRequests = [];
let requests = 0,
  loaded = [];
globalThis.fetch = (url) => {
  if (url.startsWith('/api/contacts'))
    return Promise.resolve({ ok: true, json: async () => ({ contacts: [] }) });
  requests++;
  return new Promise((resolve) =>
    pendingRequests.push(() => resolve({ ok: true, arrayBuffer: async () => vertices.buffer }))
  );
};
try {
  const loaderView = {
    arborBounds: true,
    center: [0, 0, 0],
    rotation: [0, 0, 0, 1],
    scale: 1,
    settings: { mode: 'activity' },
    selected: -1,
    detailCandidates: () => [1, 2, 3, 4, 5],
    setAutoArbors: (arbors) => {
      loaded = arbors;
    }
  };
  const updateDetails = installDetailLoader(loaderView);
  updateDetails();
  assert.equal(requests, 3, 'At most three neurons may load concurrently');
  pendingRequests.shift()();
  await new Promise(setImmediate);
  assert.equal(requests, 4, 'Completing a neuron should release one request slot');
  while (pendingRequests.length) {
    pendingRequests.shift()();
    await new Promise(setImmediate);
  }
  assert.equal(loaded.length, 5);
  loaderView.center = [1, 0, 0];
  updateDetails();
  assert.equal(requests, 5, 'Moving the camera must reuse cached neurons');
} finally {
  globalThis.fetch = originalFetch;
}
console.log('PASS: detail loader concurrency, queue progress and cached neuron reuse.');

const performanceDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'performance');
let clock = 0,
  retryRequests = 0,
  contactRequests = 0,
  uploadFails = true,
  recovered = [];
Object.defineProperty(globalThis, 'performance', {
  configurable: true,
  value: { now: () => clock }
});
globalThis.fetch = async (url) => {
  if (url.startsWith('/api/contacts'))
    return ++contactRequests === 1
      ? { ok: false, status: 503 }
      : { ok: true, json: async () => ({ contacts: [] }) };
  if (++retryRequests === 1) return { ok: false, status: 503 };
  return { ok: true, arrayBuffer: async () => vertices.buffer };
};
try {
  const retryView = {
    arborBounds: true,
    center: [0, 0, 0],
    rotation: [0, 0, 0, 1],
    scale: 1,
    settings: { mode: 'activity' },
    selected: -1,
    detailCandidates: () => [9],
    setAutoArbors: (arbors) => {
      if (uploadFails) {
        uploadFails = false;
        throw Error('GPU upload failed');
      }
      recovered = arbors;
    }
  };
  const updateRetry = installDetailLoader(retryView);
  updateRetry();
  await new Promise(setImmediate);
  updateRetry();
  await new Promise(setImmediate);
  assert.equal(retryRequests, 1, 'Failures must not cause request flooding');
  clock = 5001;
  updateRetry();
  await new Promise(setImmediate);
  assert.equal(retryRequests, 2, 'A stationary view must recover after a transient failure');
  assert.equal(
    recovered.length,
    0,
    'Transient contact failures must not be cached as empty results'
  );
  clock = 10002;
  updateRetry();
  await new Promise(setImmediate);
  assert.equal(retryRequests, 3);
  assert.equal(recovered.length, 0, 'A failed render must not leave a completed cache entry');
  clock = 15003;
  updateRetry();
  await new Promise(setImmediate);
  assert.equal(retryRequests, 4, 'GPU upload failures must allow a later retry');
  assert.equal(recovered[0].index, 9);
} finally {
  globalThis.fetch = originalFetch;
  Object.defineProperty(globalThis, 'performance', performanceDescriptor);
}
console.log('PASS: bounded retry delay and recovery without camera movement.');
