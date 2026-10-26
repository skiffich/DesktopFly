import assert from 'node:assert/strict';
import { retinalMap, retinalCell } from '../FlyWire/runtime/retina.mjs';
import { validateSensors } from '../FlyWire/runtime/desktop-program.mjs';
const nodes = Array.from({length: 288}, (_, i) => ({ side: i < 144 ? 'left' : 'right', position: [0, i % 144, i % 8] }));
const cells = retinalMap(nodes, nodes.map((_, i) => i));
assert.equal(new Set(cells.flat()).size, 288);
assert.ok(cells.slice(0,72).flat().every(i => i < 144));
assert.ok(cells.slice(72).flat().every(i => i >= 144));
const s = {x: 500, y: 400, heading: 0, cursorX: 900, cursorY: 600,
  bounds: {left: 0, top: 0, right: 1920, bottom: 1080}, retina: Array(144).fill(.5), places: []};
assert.equal(retinalCell(s, {x: 0, y: 400}), -1);
assert.ok(retinalCell(s, {x: 600, y: 300}) < 72);
assert.ok(retinalCell(s, {x: 600, y: 500}) >= 72);
const eyes = {eyes: Array(144).fill(.5), lightOn: Array(144).fill(.2), lightOff: Array(144).fill(0)};
assert.equal(validateSensors({...s, ...eyes}).eyes.length, 144);
for (const bad of [{...eyes, lightOn: null}, {...eyes, lightOff: [0]}, {...eyes, eyes: Array(144).fill(NaN)}])
  assert.throws(() => validateSensors({...s, ...bad}));
console.log('PASS: spatial retinal pools, bilateral projection, behind-head rejection and eye channel validation.');
