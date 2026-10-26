import { DesktopProgram } from '../FlyWire/runtime/desktop-program.mjs';
import assert from 'node:assert/strict';
import { Connectome } from '../FlyWire/runtime/connectome.mjs';
import { Brain } from '../FlyWire/runtime/brain.mjs';
import { validateSensors } from '../FlyWire/runtime/desktop-program.mjs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sensor = {
  x: 500,
  y: 400,
  cursorX: 200,
  cursorY: 200,
  heading: 0,
  bounds: { left: 0, top: 0, right: 1920, bottom: 1080 },
  retina: Array(144).fill(0.5),
  places: [{ x: 1200, y: 600, kind: 'shelter' }],
  paused: false,
  dead: false
};
assert.equal(validateSensors(sensor).retina.length, 144);
for (const invalid of [
  { ...sensor, x: NaN },
  { ...sensor, retina: [1] },
  { ...sensor, retina: Array(144).fill(2) },
  { ...sensor, places: [{ x: 0, y: 0, kind: 'run-command' }] },
  { ...sensor, bounds: { left: 1, right: 0, top: 0, bottom: 1 } }
])
  assert.throws(() => validateSensors(invalid));
const graph = new Connectome(resolve(root, 'FlyWire/derived/brain'));
assert.equal(graph.n, 139255);
assert.equal(graph.targets.length, 16847997);
assert.equal(graph.manifest.synapses, 54492922);
for (const i of [0, 1000, graph.n - 1]) {
  const neuron = graph.neuron(i);
  assert.equal(typeof neuron.id, 'string');
  assert.ok(neuron.position.every(Number.isFinite));
}
const brain = new Brain(graph);
brain.step(0);
assert.equal(brain.snapshot().programId, null);
assert.equal(
  'desktop' in brain.snapshot(),
  false,
  'The core must not expose desktop state without a program'
);
assert.throws(() => brain.sense(sensor));
assert.throws(() => brain.connect({ id: '../desktop' }));
let stopped = false,
  output = 0,
  input = 0;
brain.connect({
  id: 'counter',
  receive(value) {
    if (!Number.isInteger(value)) throw Error('Invalid input');
    input = value;
  },
  isConnected: () => true,
  encode(core) {
    core.current[0] += input;
  },
  update(core) {
    output = core.lastSpike[0];
  },
  stop() {
    stopped = true;
  },
  snapshot: () => ({ output })
});
assert.throws(() => brain.sense(NaN));
brain.sense(3);
brain.step(1);
assert.equal(brain.snapshot().programId, 'counter');
assert.equal(output, brain.tick, 'A different program can drive and read the same neural core');
const previousTick = brain.tick;
brain.connect(null);
assert.ok(stopped);
assert.equal(brain.tick, previousTick, 'Disconnecting must preserve the brain');
brain.connect(new DesktopProgram(graph));
assert.equal(brain.program.visual.length, 11391);
assert.ok(brain.program.outputs.left.length > 0);
assert.ok(brain.program.outputs.right.length > 0);
brain.step(10);
assert.equal(brain.program.action.vx, 0);
assert.throws(() => brain.stimulus(-1));
assert.throws(() => brain.stimulus(0, Infinity));
for (let tick = 0; tick < 240; tick++) {
  const now = tick * 10;
  brain.sense(validateSensors(sensor), now);
  brain.step(now);
}
assert.ok(brain.tick > 200);
assert.ok(brain.fired.length > 0);
assert.ok(
  brain.program.motor.left + brain.program.motor.right > 0,
  'Sensory inputs must reach descending readout through real connectivity'
);
assert.ok(
  Math.hypot(brain.program.action.vx, brain.program.action.vy) > 0,
  'Descending activity must enable movement'
);
assert.ok(Number.isFinite(brain.program.action.vx));
let tailSpikes = 0;
for (let i = 0; i < 300; i++) {
  brain.step(20000 + i * 10);
  if (i > 220) tailSpikes += brain.fired.length;
}
assert.equal(tailSpikes, 0, 'Activity must decay after sensory input ends');
assert.equal(
  brain.lastSpike.every((tick) => tick < brain.tick - 28),
  true,
  'Rendering must not retain saturated activity'
);
const dark = validateSensors({
  ...sensor,
  retina: Array(144).fill(0.13),
  heading: Math.atan2(145 - 400, 57 - 500),
  places: [{ x: 57, y: 161, x1: 29, x2: 85, kind: 'bin' }]
});
for (let i = 0; i < 600; i++) {
  brain.sense(dark, 50000 + i * 10);
  brain.step(50000 + i * 10);
}
assert.ok(brain.program.action.drive > 0.005, 'Aligned flight over a dark desktop must not stall');
const alarm = validateSensors({
  ...dark,
  cursorX: 505,
  cursorY: 400,
  motion: Array(144).fill(0.5)
});
for (let i = 0; i < 300; i++) {
  brain.sense(alarm, 60000 + i * 10);
  brain.step(60000 + i * 10);
}
assert.equal(brain.program.action.mode, 'flee', 'Full connectome activity must decode alarm into escape');
assert.equal(brain.program.encoding.curiosity, 0, 'Neural alarm must suppress pursuit');
tailSpikes = 0;
for (let i = 0; i < 300; i++) {
  brain.step(80000 + i * 10);
  if (i > 220) tailSpikes += brain.fired.length;
}
assert.equal(tailSpikes, 0, 'A startle must not create permanent recurrent excitation');
brain.step(99999);
assert.equal(brain.program.action.vx, 0, 'Stale sensors must stop the fly');
assert.equal(brain.program.action.vy, 0);
for (const pool of Object.values(brain.program.outputs)) pool.length = 0;
brain.sense(validateSensors(sensor), 100000);
brain.step(100000);
assert.equal(brain.program.action.drive, 0, 'Disabling descending readout must disable motion');
assert.equal(Math.hypot(brain.program.action.vx, brain.program.action.vy), 0);
brain.paused = true;
const tick = brain.tick;
brain.step(100000);
assert.equal(brain.tick, tick);
for (const index of [-1, graph.n, NaN, 1.5, '0']) assert.throws(() => brain.probe(index));
const index = graph.targets[0],
  source = graph.sources[0];
brain.previousFired = [source];
brain.recurrentScale = 0.5;
const probe = brain.probe(index);
assert.equal(probe.index, index);
assert.equal(probe.tick, brain.tick);
assert.equal(probe.threshold, 1 + brain.adaptation[index]);
assert.equal(probe.current, brain.current[index]);
assert.equal(probe.fired, brain.fired.includes(index));
assert.ok(probe.contributions.length <= 6);
assert.ok(probe.contributions.length > 0);
let synaptic = 0;
for (let p = graph.incomingOffsets[index]; p < graph.incomingOffsets[index + 1]; p++) {
  const edge = graph.incomingEdges[p];
  if (graph.sources[edge] === source) synaptic += brain.weights[edge] * 0.5;
}
assert.equal(probe.external, probe.current - synaptic);
for (let i = 1; i < probe.contributions.length; i++)
  assert.ok(Math.abs(probe.contributions[i - 1].value) >= Math.abs(probe.contributions[i].value));
console.log(
  'PASS: full graph; sensory validation; biological IDs; sensory-to-descending-to-motor loop; invalid stimulus; stale-input stop; pause.'
);
