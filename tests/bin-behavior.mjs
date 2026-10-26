import assert from 'node:assert/strict';
import {validateSensors} from '../FlyWire/runtime/desktop-program.mjs';
import {Embodiment} from '../FlyWire/runtime/desktop-behavior.mjs';
const s=validateSensors({x:500,y:400,heading:0,cursorX:1800,cursorY:900,bounds:{left:0,top:0,right:1920,bottom:1080},retina:Array(144).fill(.4),places:[{x:700,y:500,kind:'bin',full:true,x1:672,x2:728}]});
const body=new Embodiment();body.perceive(s,0);assert.equal(body.goal.kind,'bin');
body.perceive({...s,places:[]},100);assert.notEqual(body.goal.kind,'bin');
assert.throws(()=>validateSensors({...s,places:[{...s.places[0],full:'yes'}]}));
assert.equal(s.places[0].full,true);
console.log('PASS: covered bin immediately loses landing eligibility; bin state validated.');
