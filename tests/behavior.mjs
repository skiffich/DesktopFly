import assert from 'node:assert/strict';
import { Embodiment } from '../FlyWire/runtime/desktop-behavior.mjs';
import { validateSensors } from '../FlyWire/runtime/desktop-program.mjs';
import { sensors } from './desktop-fixture.mjs';
const s = validateSensors({...sensors, x:500, y:284,
  movementBounds:{left:40,top:40,right:1880,bottom:1040},
  places:[{x:500,y:300,x1:450,x2:550,kind:'surface'}]});
const motor = {left:.02,right:.02,central:.02};
const goal = {...s.places[0], y:284, surfaceY:300};
const intent = {goal, escape:false, inspect:false, alarmPoint:{x:510,y:284}};
const body = new Embodiment();
assert.equal(body.command(s,intent,motor,0).mode, 'approach');
assert.equal(body.command(s,intent,motor,160).mode, 'idle');
assert.equal(body.command(s,{...intent,inspect:true},motor,500).mode, 'sniff');
assert.equal(body.command(s,{...intent,inspect:true},motor,10000).mode, 'sniff', 'No timer schedules a new behavior');
let action = body.command(s,intent,motor,10400);
assert.equal(action.mode,'crawl');assert.ok(action.vx > 0 && action.land);
action = body.command({...s,x:543},intent,motor,10500);
assert.equal(action.vx,0,'Endpoint turn has a mechanical pause');
assert.ok(body.command({...s,x:543},intent,motor,10800).vx < 0);
const next = {...intent, goal:{kind:'waypoint',x:1000,y:600}};
action = body.command(s,next,motor,11000);
assert.equal(action.mode,'takeoff');assert.equal(action.vy,0);
assert.ok(body.command(s,next,motor,11220).vy < 0);
assert.equal(body.command(s,next,motor,11500).mode,'fly');
const hover = new Embodiment();
assert.equal(hover.command({...s,y:274},intent,motor,0).land,false,'Cannot walk while above the surface');
const escaping = new Embodiment();let sensor={...s};
for(let frame=0;frame<8;frame++) {
  action=escaping.command(sensor,{...intent,escape:true},motor,frame*16);
  sensor={...sensor,heading:action.heading};
}
assert.equal(action.mode,'flee');assert.ok(action.vx < 0);
for(const [x,y,heading,axis,sign] of [[41,500,Math.PI,'vx',1],[1879,500,0,'vx',-1],
  [500,41,-Math.PI/2,'vy',1],[500,1039,Math.PI/2,'vy',-1]]) {
  const edge={...s,x,y,heading};
  action=new Embodiment().command(edge,{...next,goal:{kind:'waypoint',x:x+Math.cos(heading)*240,y:y+Math.sin(heading)*240}},motor,0);
  assert.ok(action[axis]*sign >= 0,'Mechanical bounds constrain velocity');
}
action=body.command(s,intent,{left:0,right:0,central:0},12000);
assert.equal(Math.hypot(action.vx,action.vy),0);assert.equal(action.goal,null);
assert.equal(new Embodiment().command(s,{...intent,goal:null},motor,0).mode,'offline');
console.log('PASS: neural intents control flight/contact modes; landing, crawling, turn dwell, takeoff, escape, walls and silent motor stop.');
