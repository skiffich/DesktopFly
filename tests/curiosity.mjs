import assert from 'node:assert/strict';
import { Embodiment } from '../FlyWire/runtime/desktop-behavior.mjs';
import { validateSensors, DesktopProgram } from '../FlyWire/runtime/desktop-program.mjs';
const s = validateSensors({x: 500, y: 400, heading: 0, cursorX: 850, cursorY: 400,
  bounds: {left: 0, top: 0, right: 1920, bottom: 1080}, retina: Array(144).fill(.5), places: []});
const body = new Embodiment();
let p = body.perceive(s, 0);
assert.ok(p.cursorVisible && p.curiosity > .5 && p.reward > .5);
assert.equal(body.goal.kind, 'cursor');
assert.ok(Math.hypot(body.goal.x - s.cursorX, body.goal.y - s.cursorY) >= 240);
const motor = {left: .02, right: .02, central: .02};
assert.equal(body.command(s, p, {left:0, right:0, central:0}, 0).vx, 0);
p = body.perceive({...s, cursorX: 550}, 100);
assert.ok(p.fleeing && p.reward === 0 && p.curiosity === 0);
let escaping = {...s, cursorX:550};
let command;
for(let tick=0;tick<8;tick++) {
  p = body.perceive(escaping, 100 + tick * 16);
  command = body.command(escaping, p, motor, 100 + tick * 16);
  escaping = {...escaping, heading:command.heading};
}
assert.ok(command.vx < 0, 'Escape turns away from cursor over successive motor frames');
const behind = new Embodiment().perceive({...s, cursorX: 150}, 0);
assert.equal(behind.cursorVisible, false);
assert.ok(behind.cursorOdor > 0 && behind.curiosity > 0);
const bin = {x: 900, y: 500, kind:'bin', full:true};
const full = new Embodiment().perceive({...s, places:[bin]}, 0);
const empty = new Embodiment().perceive({...s, places:[{...bin, full:false}]}, 0);
assert.ok(full.binOdor > empty.binOdor * 4);
assert.equal(new Embodiment().perceive(s, 0).binOdor, 0);
const nodes = [
  {group:'sensory', class:'visual',side:'left',position:[0,0,0]},
  {group:'sensory',class:'olfactory'}, {group:'sensory',class:'gustatory'},
  {group:'central',class:'DAN',type:'PAM01'}, {group:'central',class:'DAN',type:'PPL101'},
  {group:'central',type:'EPG'}
];
const program = new DesktopProgram({nodes});
program.receive(s, 0);
const brain = {tick:0, current:new Float32Array(6), rates:new Float32Array(6)};
for(let tick=0;tick<17;tick++){brain.tick=tick;program.encode(brain,tick);}
assert.ok(brain.current[1] > 0 && brain.current[3] > 0 && brain.current[5] > 0);
assert.equal(brain.current[4], 0, 'Safe cursor must not directly excite aversion');
console.log('PASS: cursor interest, safe orbit, fear priority, virtual odor, bin preference and distinct neural inputs.');
