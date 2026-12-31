import test from 'node:test';
import assert from 'node:assert/strict';
import {createVolumeMotion,volumeMotionRebase,volumeMotionTick,renderVolumeMotion} from './volume-motion.js';
test('fixed simulation ticks yield continuous rendered feet and walking gait, without alternating idle frames',()=>{
 const m=createVolumeMotion([0,0,3072]);let p=[0,0,3072],acc=0,steps=[];
 for(let i=0;i<120;i++){acc+=1000/60;while(acc>=50){acc-=50;volumeMotionTick(m,p);p=[p[0]+12,0,3072];}
  const out=renderVolumeMotion(m,p,acc/50,1000/60,true);if(i>10)steps.push(out);
 }
 assert.ok(steps.every(s=>s.travel>2&&s.travel<6&&s.moving));assert.ok(steps.every(s=>s.gait>.7));
 let last=m.visual[0];volumeMotionRebase(m,[p[0]-7,0,3072]);const corrected=renderVolumeMotion(m,[p[0]-7,0,3072],0,16,true);assert.ok(Math.abs(corrected.position[0]-last)<2);
 for(let i=0;i<20;i++)renderVolumeMotion(m,[p[0]-7,0,3072],0,16,false);assert.ok(m.gait<.05);
});
test('normal running gait has a readable physical stride instead of five cycles per second',()=>{
 const m=createVolumeMotion([0,0,3072]);let p=[0,0,3072],acc=0;
 for(let i=0;i<120;i++){acc+=1000/60;while(acc>=50){acc-=50;volumeMotionTick(m,p);p=[p[0]+12,0,3072];}renderVolumeMotion(m,p,acc/50,1000/60,true);}
 assert.ok(m.walkPhase/(Math.PI*2)>3.5&&m.walkPhase/(Math.PI*2)<4.5);
});
