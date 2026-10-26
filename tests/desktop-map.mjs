import assert from 'node:assert/strict';
import { mapPoint, observations, pickObservation } from '../FlyVisualizer/programs/desktop.js';
const state = {
  desktop: {
    connected: true,
    x: 100,
    y: 100,
    bounds: { left: 0, top: 0, right: 1600, bottom: 900 },
    places: [{ x: 800, y: 450, x1: 600, x2: 1000, kind: 'visual-line' }]
  },
  action: { goal: { x: 1200, y: 600, kind: 'bin' } }
};
assert.deepEqual(mapPoint({ x: 800, y: 450 }, state.desktop.bounds, 800, 450), { x: 400, y: 225 });
assert.deepEqual(
  mapPoint({ x: -800, y: -450 }, { left: -1600, top: -900, right: 0, bottom: 0 }, 800, 450),
  { x: 400, y: 225 }
);
assert.equal(pickObservation(state, 50, 50, 800, 450).kind, 'fly');
assert.equal(pickObservation(state, 600, 300, 800, 450).kind, 'goal');
assert.equal(pickObservation(state, 350, 225, 800, 450).kind, 'visual-line');
assert.equal(pickObservation(state, 350, 225, 800, 450, false), null);
assert.equal(pickObservation(state, 750, 400, 800, 450), null);
assert.equal(observations(null).length, 0);
assert.equal(observations({ desktop: { connected: false } }).length, 0);
assert.throws(() => mapPoint({ x: 0, y: 0 }, { left: 0, right: 0, top: 0, bottom: 10 }, 100, 100));
console.log(
  'PASS: proportional desktop coordinates, fly/target/line picking, hidden layers, empty areas and offline state.'
);
