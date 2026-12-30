import test from 'node:test';
import assert from 'node:assert/strict';
import {drillCycle,advanceDrillMotion,drillShake,DRILL_CYCLE_MS,DRILL_LIFT} from './drill-motion.js';
test('drill lowers, works, raises and pauses in a seamless cycle',()=>{
 assert.equal(drillCycle(0).lift,DRILL_LIFT);assert.equal(drillCycle(470).lift,0);
 assert.equal(drillCycle(1000).stage,'drill');assert.equal(drillCycle(1700).stage,'raise');
 assert.ok(drillCycle(1700).lift>0&&drillCycle(1700).lift<DRILL_LIFT);
 assert.equal(drillCycle(2000).speed,0);assert.deepEqual(drillCycle(DRILL_CYCLE_MS),drillCycle(0));
});
test('drill never generates contact dust while raised, and settles when stopped',()=>{
 let m;const stages=new Set();for(let t=0;t<=DRILL_CYCLE_MS+500;t+=16){m=advanceDrillMotion(m,t,true);stages.add(m.stage);if(m.contact)assert.ok(m.lift<.6&&m.stage==='drill');}
 assert.equal(stages.size,4);let previous=m.lift;for(let t=DRILL_CYCLE_MS+500;t<DRILL_CYCLE_MS+1100;t+=16){m=advanceDrillMotion(m,t,false);assert.ok(m.lift>=previous);assert.equal(m.contact,false);previous=m.lift;}
 assert.equal(m.lift,DRILL_LIFT);assert.equal(m.stage,'rest');
});

test('frame vibration is bounded and exists only when cutting',()=>{
 let max=0;for(let i=0;i<1000;i+=16){const d=drillShake({contact:true},i);max=Math.max(max,Math.hypot(d.x,d.y));assert.deepEqual(drillShake({contact:false},i),{x:0,y:0});}
 assert.ok(max>.38&&max<.65);
});
