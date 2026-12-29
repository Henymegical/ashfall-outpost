import test from 'node:test';
import assert from 'node:assert/strict';
import {caveCreaturePose} from './creature-motion.js';
test('gait phase follows actual distance, not time or intended velocity',()=>{
  const a={},b={},sample={id:2,x:0,y:0};
  const start=caveCreaturePose(a,sample,0,0);
  caveCreaturePose(b,sample,0,0);
  let pose;
  for(let i=1;i<=10;i++)pose=caveCreaturePose(a,{...sample,x:i*.5},i*50,i*50);
  const slow=pose;
  for(let i=1;i<=10;i++)pose=caveCreaturePose(b,{...sample,x:i*2},i*50,i*50);
  assert.ok(pose.gait>slow.gait);
  assert.ok(Math.abs((pose.walkPhase-start.walkPhase)/(slow.walkPhase-start.walkPhase)-4)<.001);
  for(let i=11;i<=25;i++)pose=caveCreaturePose(b,{...sample,x:20},i*50,i*50);
  assert.ok(pose.gait<.01);
  assert.equal(pose.moving,false);
});
