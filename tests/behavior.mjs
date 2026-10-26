import assert from 'node:assert/strict';
import { Embodiment } from '../FlyWire/runtime/desktop-behavior.mjs';
import { validateSensors } from '../FlyWire/runtime/desktop-program.mjs';
const base = {
  x: 500,
  y: 284,
  cursorX: 1800,
  cursorY: 900,
  heading: 0,
  bounds: { left: 0, top: 0, right: 1920, bottom: 1080 },
  movementBounds: { left: 40, top: 40, right: 1880, bottom: 1040 },
  retina: Array(144).fill(0.4),
  motion: Array(144).fill(0),
  places: [{ x: 500, y: 300, x1: 450, x2: 550, kind: 'visual-line', strength: 0.8 }]
};
const s = validateSensors(base),
  motor = { left: 0.02, right: 0.02, central: 0.02 };
const body = new Embodiment();
let p = body.perceive(s, 0);
let action = body.command(s, p, motor, 0);
assert.equal(action.mode, 'approach');
assert.equal(action.land, false);
p = body.perceive(s, 160);
action = body.command(s, p, motor, 160);
assert.equal(action.mode, 'idle');
assert.equal(action.land, true);
p = body.perceive(s, 1000);
action = body.command(s, p, motor, 1000);
assert.equal(action.mode, 'sniff');
p = body.perceive(s, 3000);
action = body.command(s, p, motor, 3000);
assert.equal(action.mode, 'crawl');
assert.ok(action.vx > 0);
assert.equal(action.land, true);
const atEnd = { ...s, x: 543 };
p = body.perceive(atEnd, 3300);
action = body.command(atEnd, p, motor, 3300);
assert.equal(action.vx, 0, 'Crawler pauses to turn');
assert.equal(action.heading, Math.PI);
p = body.perceive(atEnd, 3550);
action = body.command(atEnd, p, motor, 3550);
assert.ok(action.vx < 0, 'Crawler reverses after its turning pause');
const lost = { ...s, places: [] };
p = body.perceive(lost, 3600);
assert.equal(body.mode, 'crawl', 'One missing capture must not cause takeoff');
p = body.perceive(lost, 4000);
assert.equal(body.mode, 'fly', 'Persistently missing support must cause takeoff');
const hover = new Embodiment(),
  above = { ...s, y: 274 };
p = hover.perceive(above, 0);
hover.command(above, p, motor, 0);
p = hover.perceive(above, 1000);
action = hover.command(above, p, motor, 1000);
assert.equal(action.land, false, 'Cannot walk while hovering above a nearby surface');
const weak = new Embodiment();
p = weak.perceive({ ...s, places: [{ ...s.places[0], strength: 0.1 }] }, 0);
assert.equal(weak.goal.kind, 'waypoint', 'Weak line is not a landing surface');
body.takeoff(s, 5000);
p = body.perceive(s, 5000);
action = body.command(s, p, motor, 5000);
assert.equal(action.mode, 'takeoff');
assert.equal(action.land, true);
assert.equal(action.vy, 0);
p = body.perceive(s, 5220);
action = body.command(s, p, motor, 5220);
assert.equal(action.land, false);
assert.ok(action.vy < 0, 'Prepared fly must lift from its surface');
p = body.perceive(s, 5500);
action = body.command(s, p, motor, 5500);
assert.equal(action.mode, 'fly');
assert.equal(action.land, false, 'Takeoff cooldown prevents immediate relanding');
for (const [x, y, heading, axis, sign] of [
  [41, 500, Math.PI, 'vx', 1],
  [1879, 500, 0, 'vx', -1],
  [500, 41, -Math.PI / 2, 'vy', 1],
  [500, 1039, Math.PI / 2, 'vy', -1]
]) {
  const obstacle = new Embodiment(),
    sensor = { ...s, x, y, heading };
  p = obstacle.perceive(sensor, 0);
  action = obstacle.command(sensor, p, motor, 0);
  assert.ok(p.wallThreat > 0.9);
  assert.ok(action[axis] * sign >= 0, 'Wall velocity must point inward');
}
const startled = new Embodiment();
p = startled.perceive({ ...s, motion: Array(144).fill(0.5) }, 0);
assert.ok(p.motionThreat > 0.2);
assert.equal(startled.mode, 'flee');
const cursor = new Embodiment();
p = cursor.perceive({ ...s, cursorX: 510, cursorY: 285 }, 0);
assert.ok(p.cursorThreat > 0.9);
assert.equal(cursor.mode, 'flee');
action = cursor.command(s, p, { left: 0, right: 0, central: 0 }, 0);
assert.equal(Math.hypot(action.vx, action.vy), 0, 'Zero neural output must prohibit movement');
for (const invalid of [
  { ...base, motion: Array(144).fill(-1) },
  { ...base, cursorSpeed: Infinity },
  { ...base, movementBounds: { left: -10, top: 0, right: 1900, bottom: 1000 } },
  { ...base, places: [{ x: 500, y: 300, kind: 'visual-line', x1: 500, x2: 490 }] }
])
  assert.throws(() => validateSensors(invalid));
console.log(
  'PASS: landing, sniffing, crawling, endpoint reversal, vanished surface, four walls, cursor obstacle, visual startle, neural gate and invalid sensor payloads.'
);
