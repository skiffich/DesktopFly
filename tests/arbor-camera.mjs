import assert from 'node:assert/strict';
import { arborPath, arborLines } from '../FlyWire/runtime/arbor.mjs';
import {
  boundsOf,
  projectPoint,
  planeVector,
  initialRotation,
  rotationMatrix,
  trackball,
  trackballRotation,
  multiplyQuaternion,
  normalizeQuaternion
} from '../FlyVisualizer/camera.js';
import { BrainRenderer } from '../FlyVisualizer/renderer.js';
function records(nodes) {
  const b = Buffer.alloc(nodes.length * 16);
  nodes.forEach(([x, y, z, p], i) => {
    b.writeFloatLE(x, i * 16);
    b.writeFloatLE(y, i * 16 + 4);
    b.writeFloatLE(z, i * 16 + 8);
    b.writeInt32LE(p, i * 16 + 12);
  });
  return b;
}
const path = arborPath(
  records([
    [0, 0, 0, -1],
    [3, 0, 0, 0],
    [3, 4, 0, 1],
    [0, 4, 0, 2]
  ]),
  [0, 0, 0]
);
assert.equal(path.maxDistanceNm, 10);
assert.equal(path.distances[3], 1);
assert.ok(Math.abs(path.distances[2] - 0.7) < 1e-6);
assert.equal(arborLines(path).length, 24);
assert.throws(
  () =>
    arborPath(
      records([
        [0, 0, 0, 1],
        [1, 0, 0, 2],
        [2, 0, 0, 0]
      ]),
      [0, 0, 0]
    ),
  /Cyclic/
);
for (const nodes of [[[0, 0, 0, 8]], [[NaN, 0, 0, -1]], [[0, 0, 0, -2]]])
  assert.throws(() => arborPath(records(nodes), [0, 0, 0]));
assert.throws(() => arborPath(new Uint8Array(15), [0, 0, 0]));
const forest = arborPath(
  records([
    [0, 0, 0, -1],
    [10, 0, 0, -1],
    [12, 0, 0, 1]
  ]),
  [0, 0, 0]
);
assert.equal(forest.components, 2);
const view = { center: [30, 40, 50], scale: 100, camera: 3, rotation: [0, 0, 0, 1] };
assert.deepEqual(projectPoint(view.center, view, 1), { x: 0, y: 0.18, depth: 3 });
for (const aspect of [0.6, 2]) {
  const offset = planeVector(0.4, 0.3, view, aspect),
    p = projectPoint(
      offset.map((v, i) => v + view.center[i]),
      view,
      aspect
    );
  assert.ok(Math.abs(p.x - 0.4) < 1e-10);
  assert.ok(Math.abs(p.y - (-0.3 + 0.18)) < 1e-10);
}
assert.equal(
  projectPoint(
    [0, 0, 400],
    { center: [0, 0, 0], scale: 100, camera: 3, rotation: [0, 0, 0, 1] },
    1
  ),
  null
);
assert.deepEqual(boundsOf([0, 0, 0, 10, 20, 30]), { center: [5, 10, 15], radius: 15 });
assert.throws(() => boundsOf([0, NaN, 0]));
const rotated = { ...view, rotation: initialRotation() };
for (const aspect of [0.6, 2]) {
  const offset = planeVector(0.4, 0.3, rotated, aspect),
    p = projectPoint(
      offset.map((v, i) => v + rotated.center[i]),
      rotated,
      aspect
    );
  assert.ok(Math.abs(p.x - 0.4) < 1e-10);
  assert.ok(Math.abs(p.y + 0.12) < 1e-10);
}
let q = initialRotation();
for (let i = 0; i < 1000; i++)
  q = normalizeQuaternion(
    multiplyQuaternion(trackballRotation(trackball(0.1, 0.2), trackball(0.12, 0.25)), q)
  );
assert.ok(Math.abs(Math.hypot(...q) - 1) < 1e-12);
const matrix = rotationMatrix(q);
for (let axis = 0; axis < 3; axis++)
  assert.ok(Math.abs(Math.hypot(...matrix.slice(axis * 3, axis * 3 + 3)) - 1) < 1e-10);
const anchor = [50, 60, 70],
  zoomView = {
    ...rotated,
    positions: new Float32Array(3),
    baseScale: 100,
    settings: {},
    anchorAt: () => anchor
  },
  before = projectPoint(anchor, zoomView, 1);
BrainRenderer.prototype.zoom.call(zoomView, -200, 100, 100);
const target = zoomView.focusTween,
  after = projectPoint(
    anchor,
    { ...zoomView, center: target.target, scale: target.targetScale },
    1
  );
assert.ok(Math.abs(before.x - after.x) < 1e-10);
assert.ok(Math.abs(before.y - after.y) < 1e-10);
assert.ok(target.targetScale < zoomView.scale);
BrainRenderer.prototype.zoom.call(zoomView, 1e8, 100, 100);
assert.ok(zoomView.focusTween.targetScale <= 10000);
assert.throws(() => normalizeQuaternion([0, 0, 0, 0]));
console.log(
  'PASS: geodesic branch distance, forests, malformed/cyclic records; camera projection, pan basis, near clipping, bounds.'
);
