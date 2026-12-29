import test from 'node:test';
import assert from 'node:assert/strict';
import {caveCreaturePose,creatureHitTint,creatureImpact} from './creature-motion.js';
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

test('dash uses a stable long bound and never aliases into rapid tiny footsteps',()=>{
  const v={},sample={id:2,x:0,y:0,charge:500};
  let previous=caveCreaturePose(v,sample,450,450);
  assert.ok(previous.brace>0);
  let pose;
  for(let t=500;t<780;t+=16){
    pose=caveCreaturePose(v,{...sample,x:(t-500)*.345},t,t);
    assert.ok(pose.walkPhase-previous.walkPhase<=Math.PI*2*3.5*.05+.001);
    previous=pose;
  }
  assert.ok(pose.dash>.95);
  for(let t=800;t<1120;t+=16)pose=caveCreaturePose(v,{...sample,charge:0,x:93.84},t,t);
  assert.ok(pose.dash<.01);
  assert.ok(pose.gait<.05);
});

test('carapace response fades with attack and damage instead of switching colour abruptly',()=>{
  const v={},base={id:2,x:0,y:0,charge:500,flash:680};
  const first=caveCreaturePose(v,base,500,500);
  const second=caveCreaturePose(v,base,560,560);
  const last=caveCreaturePose(v,{...base,charge:0},690,690);
  assert.equal(first.impact,1);
  assert.ok(second.impact>0&&second.impact<first.impact);
  assert.equal(last.impact,0);
  assert.ok(last.attack<second.attack&&last.attack>0);
});

test('shell and legs share a synchronized damage flash and return to their exact palette',()=>{
  const shell=0x83636c,leg=0x6f505f;
  for(const color of [shell,leg,0xa27b78,0x4a3547]){
    const full=creatureHitTint(color,1),half=creatureHitTint(color,.5);
    assert.ok(full>half&&half>color);
    assert.equal(creatureHitTint(color,0),color);
  }
});

test('surface and cave impact clocks drive the same normalized envelope',()=>{
  for(const duration of [160,180]){
    assert.equal(creatureImpact(1000,1000-duration,duration),1);
    assert.equal(creatureImpact(1000,1000-duration/2,duration),.5);
    assert.equal(creatureImpact(1000,1000,duration),0);
    assert.equal(creatureImpact(0,300,duration),0);
  }
  assert.equal(creatureImpact(undefined,300),0);
});
