import test from 'node:test';
import assert from 'node:assert/strict';
import {caveVentState,caveAttackProgress,caveAttackPath,drawCaveVent,drawCaveAttack,drawCaveSpore} from './cave-effects.js';
test('vent warning precedes the authoritative danger phase and resets',()=>{
  assert.equal(caveVentState(0).hot,false);
  assert.equal(caveVentState(2300).warning,true);
  assert.equal(caveVentState(3240).hot,false);
  assert.equal(caveVentState(3241).hot,true);
  assert.equal(caveVentState(4500).hot,false);
  assert.equal(caveVentState(1000,2500).hot,true);
});
test('attack telegraph reflects its windup and stops at blocked terrain',()=>{
  assert.equal(caveAttackProgress(150,1000,850),0);
  assert.equal(caveAttackProgress(575,1000,850),.5);
  assert.equal(caveAttackProgress(1000,1000,850),1);
  assert.equal(caveAttackPath({open:(x,y)=>x<28},0,0,1,0,90).range,24);
});
test('visual phases draw distinct warning, active and projectile effects',()=>{
  const counts={};
  const g=new Proxy({}, {get(_target,name){return (...args)=>{counts[name]=(counts[name]??0)+1;return g;};}});
  drawCaveVent(g,{x:10,y:15,offset:0},100);
  const idle=counts.fillEllipse;
  drawCaveVent(g,{x:10,y:15,offset:0},3600);
  assert.ok(counts.fillEllipse-idle>idle);
  const before=counts.strokePoints??0;
  drawCaveAttack(g,{open:()=>true},{x:0,y:0,headingX:1,headingY:0,charge:500},300,'charge');
  assert.ok(counts.strokePoints>before);
  drawCaveSpore(g,{x:10,y:15,dx:1,dy:0},120,{open:()=>true});
  assert.ok(counts.fillRect>0);
});