import assert from 'node:assert/strict';
import { DesktopProgram, validateSensors } from '../FlyWire/runtime/desktop-program.mjs';
import { retinalCell } from '../FlyWire/runtime/retina.mjs';
import { fixture, sensors } from './desktop-fixture.mjs';

const {graph,brain}=fixture(), program=new DesktopProgram(graph);
const line={kind:'visual-line',x:500,y:416,x1:420,x2:580,strength:.8};
const other={...line,x:850,y:600,x1:770,x2:930};
const s=validateSensors({...sensors,places:[line,other]});
const a=144+retinalCell(s,line), b=144+retinalCell(s,other);
assert.notEqual(a,b);
brain.rates[293]=brain.rates[294]=brain.rates[295]=.02;
brain.rates[a]=2;
program.receive(s,0);program.update(brain,0);
assert.equal(program.action.mode,'approach');
for(let now=50;now<=2000;now+=50) {
  const shift=now%100 ? 40 : -40;
  brain.rates[a]=2;brain.rates[b]=now%100 ? 4 : 1;
  program.receive({...s,places:[other,{...line,x:500+shift,x1:420+shift,x2:580+shift}]},now);
  program.update(brain,now);
  assert.equal(program.action.goal.x,500,'Moving detected endpoints must not move the landing point');
  assert.equal(program.action.goal.surfaceY,line.y,'Transient spikes must not switch the surface');
  if(now>=150) assert.ok(program.action.land,'Stable alignment must finish landing');
}
// Sustained neural evidence may still change the goal; this is not a permanent lock.
brain.rates[b]=4;
for(let now=2050;now<=2750;now+=50) {
  program.receive(s,now);program.update(brain,now);
}
assert.equal(program.action.goal.surfaceY,other.y);
program.receive({...s,places:[line]},2800);program.update(brain,2800);
assert.equal(program.action.goal.surfaceY,line.y,'A vanished support is discarded immediately');
program.receive({...s,places:[]},2850);program.update(brain,2850);
assert.equal(program.action.goal.kind,'waypoint','No invisible support may remain selected');
console.log('PASS: jittering line endpoints, competing neural spikes, completed landing, sustained switching and vanished supports.');
