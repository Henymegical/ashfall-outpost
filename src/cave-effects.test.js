import test from 'node:test';
import assert from 'node:assert/strict';
import {project,withYaw} from './projection.js';
import {caveVentState,ventVisualState,ventSteam,ventGroundHeat,caveAttackProgress,caveAttackPath,drawCaveVent,drawCaveAttack,drawCaveSpore} from './cave-effects.js';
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
  drawCaveVent(g,{x:10,y:15,offset:0},1400);
  const idle=counts.fillEllipse??0;
  drawCaveVent(g,{x:10,y:15,offset:0},3900);
  assert.ok((counts.fillEllipse??0)>idle);
  const before=counts.strokePoints??0;
  drawCaveAttack(g,{open:()=>true},{x:0,y:0,headingX:1,headingY:0,charge:500},300,'charge');
  assert.ok(counts.strokePoints>before);
  drawCaveSpore(g,{x:10,y:15,dx:1,dy:0},120,{open:()=>true});
  assert.ok(counts.fillRect>0);
});
test('spore light and continuous taper stay at the flying seed height, never the ground',()=>{
 const ovals=[],lines=[];let polygons=0,motes=0;
 const g=new Proxy({}, {get(_target,name){return (...args)=>{if(name==='fillEllipse')ovals.push(args);if(name==='lineBetween')lines.push(args);if(name==='fillPoints')polygons++;if(name==='fillRect')motes++;return g;};}});
 drawCaveSpore(g,{x:10,y:15,dx:1,dy:0,until:1500},100,{open:()=>true});
 assert.equal(ovals.length,6);assert.ok(ovals.every(a=>a[0]===ovals[0][0]&&a[1]===ovals[0][1]&&a[2]<=30&&a[3]<=28));
 assert.equal(polygons,3);assert.equal(motes,1);assert.ok(lines.length>0&&lines.length<=10);
 const count=ovals.length;drawCaveAttack(g,{open:()=>true},{x:0,y:0,aimX:1,aimY:0,windup:900},750,'spore');
 assert.equal(ovals.length,count);
 const n=lines.length;drawCaveSpore(g,{x:10,y:15,dx:1,dy:0,until:1500},100,{open:()=>false});assert.equal(lines.length,n);
});
test('spore preparation converges in two short arcs near the mouth',()=>{
 const paths=[];const g=new Proxy({}, {get(_target,name){return (...args)=>{if(name==='strokePoints')paths.push(args[0]);return g;};}});
 drawCaveAttack(g,{open:()=>true},{x:0,y:0,aimX:1,aimY:0,windup:900},750,'spore');
 assert.equal(paths.length,2);assert.ok(paths.every(p=>p.length===8));
 assert.ok(paths.flat().every(p=>Math.hypot(p.x,p.y)<27));
});

test('spore head, glow and trail follow a straight airborne path over uneven floors at every yaw',()=>{
 const ovals=[],lines=[];
 const g=new Proxy({}, {get(_target,name){return (...args)=>{if(name==='fillEllipse')ovals.push(args);if(name==='lineBetween')lines.push(args);return g;};}});
 const layout={open:()=>true,relief:{height:x=>30*Math.sin(x/12)}};
 const seed={originX:0,originY:30,originZ:10,slope:.15,dx:1,dy:0,until:1700};
 for(const yaw of [-30,60,150,240])withYaw(yaw,()=>{
   const path=[];
   for(const x of [30,60,90]){
     ovals.length=lines.length=0;drawCaveSpore(g,{...seed,x,y:30},x/.225,layout);
     const p=project(x,30);p.y-=10+x*.15;
     assert.ok(ovals.every(a=>Math.abs(a[0]-p.x)<1e-8&&Math.abs(a[1]-p.y)<1e-8));
     assert.ok(lines.length>0);
     const q=project(x+1,30);q.y-=10+(x+1)*.15;
     for(const line of lines)for(const [a,b] of [[line[0],line[1]],[line[2],line[3]]])
       assert.ok(Math.abs((a-p.x)*(q.y-p.y)-(b-p.y)*(q.x-p.x))<1e-8);
     path.push(p);
   }
   assert.ok(Math.abs(path[1].y-(path[0].y+path[2].y)/2)<1e-8);
 });
});

test('geyser warns through the heating fissure, not a circle, and keeps exact damage phases',()=>{
 const ovals=[],lines=[],rings=[];
 const g=new Proxy({}, {get(_target,name){return (...args)=>{if(name==='fillEllipse')ovals.push(args);if(name==='lineBetween')lines.push(args);if(name==='strokePoints')rings.push(args);return g;};}});
 assert.equal(ventVisualState(2069).heat,0);
 assert.ok(ventVisualState(2700).heat>ventVisualState(2300).heat);
 assert.ok(Math.abs(ventVisualState(3240).heat-ventVisualState(3241).heat)<.01);
 assert.ok(Math.abs(ventVisualState(4499).heat-ventVisualState(4500).heat)<.01);
 assert.equal(ventVisualState(3240).hot,false);assert.equal(ventVisualState(3241).hot,true);assert.equal(ventVisualState(4500).hot,false);
 drawCaveVent(g,{x:10,y:15,offset:0},3400,{open:()=>true});
 assert.equal(rings.length,0);assert.ok(lines.length>0);assert.ok(ovals.every(v=>v[2]<40&&v[3]<30));
});
test('geyser particles rise continuously and persist through the cooldown without popping',()=>{
 for(const boundary of [3240,4500]){
   const before=ventSteam(boundary-1),after=ventSteam(boundary+1),prev=new Map(before.map(p=>[p.seed,p]));
   const shared=after.filter(p=>prev.has(p.seed));assert.ok(shared.length>0);
   for(const p of shared){const q=prev.get(p.seed);assert.ok(p.y<=q.y&&Math.abs(q.y-p.y)<1);assert.ok(Math.abs(p.x-q.x)<1);assert.ok(Math.abs(p.opacity-q.opacity)<.04);}
 }
 assert.ok(ventSteam(4300).some(p=>p.y<-45));assert.ok(ventSteam(4550).some(p=>p.y<-45));
 assert.ok(ventSteam(5400).every(p=>p.y>-22));
});

test('heated soil follows a smooth delayed thermal response and cools after eruption',()=>{
 assert.equal(ventGroundHeat(1500),0);assert.ok(ventGroundHeat(3200)>ventGroundHeat(2500));
 assert.ok(ventGroundHeat(4500)>.4);assert.ok(ventGroundHeat(5000)<ventGroundHeat(4500));
 for(const boundary of [3240,4500])assert.ok(Math.abs(ventGroundHeat(boundary-1)-ventGroundHeat(boundary+1))<.01);
 assert.equal(ventGroundHeat(5900),0);
});
