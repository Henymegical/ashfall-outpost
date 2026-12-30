import test from 'node:test';
import assert from 'node:assert/strict';
import {drawSurfaceMimic,mimicPose,mimicLashPoint,mimicTellSegments} from './surface-mimic-art.js';
import {createTerrain,withTerrain,projectSurface} from '../shared/simulation/terrain.js';
import {surfaceProfile} from '../shared/simulation/surface-ecology.js';
import {PixelBrush} from './pixel-brush.js';
import {project,withYaw} from './projection.js';
function paint(enemy,at){
 const pixels=new Map();let color;
 const target={scene:{},setPosition(){return this},setDepth(){return this},setVisible(){return this},clear(){pixels.clear();return this},fillStyle(c,a){assert.ok(Number.isFinite(c)&&a>=0&&a<=1);color=c;return this;},fillRect(x,y,w,h){
   assert.ok([x,y,w,h].every(Number.isFinite));assert.ok(w>0&&h>0);assert.ok(Math.abs(x)<100&&Math.abs(y)<100);
   for(let j=0;j<h/1.6-.01;j++)for(let i=0;i<w/1.6-.01;i++)pixels.set(`${Math.round(x/1.6)+i},${Math.round(y/1.6)+j}`,color);return this;
 }};
 const pose=mimicPose(enemy,at),d=project(pose.x,pose.y),len=Math.hypot(d.x,d.y)||1,ax=d.x/len,ay=d.y/len,nx=-ay,ny=ax,p=(u,v,z)=>({x:ax*u+nx*v*.78,y:ay*u+ny*v*.68-z});
 const charge=enemy.windupUntil>at?Math.max(0,Math.min(1,(at-enemy.windupStart)/(enemy.windupUntil-enemy.windupStart))):0;
 drawSurfaceMimic(new PixelBrush(target),p,at,enemy.moving,charge,pose.attack,false);assert.ok(pixels.size>70);return JSON.stringify([...pixels].sort());
}
test('native mimic has original finite dormant, charging and striking shapes at all four yaws, with lock intact',()=>{
 const enemy={kind:'mimic',x:0,y:0,dx:1,dy:0,moving:false,aimX:1,aimY:0,lastAttackAt:0,windupStart:0,windupUntil:0,flashUntil:0};
 for(const yaw of [-30,60,150,240])withYaw(yaw,()=>{
  const rest=paint(enemy,1000),charging=paint({...enemy,windupStart:550,windupUntil:1450},1000),striking=paint({...enemy,lastAttackAt:950},1000);
  assert.notEqual(rest,charging);assert.notEqual(charging,striking);assert.notEqual(rest,striking);
  assert.equal(striking,paint({...enemy,lastAttackAt:950,dx:0,dy:1},1000));

 });
});

test('mimic lash tip and symmetric warning endpoints match actual world reach at all four yaws',()=>{
 const terrain=createTerrain(54),site=terrain.frontier.sites.find(s=>s.kind==='basalt'),profile=surfaceProfile('mimic');
 const enemy={x:site.x,y:site.y,dx:1,dy:0,aimX:1,aimY:0,lastAttackAt:1000,windupUntil:0};
 const pose=mimicPose(enemy,1000);assert.equal(pose.attack,1);assert.equal(mimicPose(enemy,999).attack,0);
 const segments=mimicTellSegments(enemy),half=Math.acos(profile.arc);assert.equal(segments.length,5);
 assert.ok(Math.abs(segments[0].a+half)<1e-10&&Math.abs(segments.at(-1).b-half)<1e-10);
 assert.ok(segments.every((s,i)=>s.radius===profile.reach&&Math.abs(s.a+segments[4-i].b)<1e-10));
 withTerrain(terrain,()=>{for(const yaw of [-30,60,150,240])withYaw(yaw,()=>{
  const foot=projectSurface(enemy.x,enemy.y),expected=projectSurface(enemy.x+profile.reach,enemy.y,3);
  const tip=mimicLashPoint(enemy,pose,profile.reach,3,foot);
  assert.ok(Math.hypot(tip.x+foot.x-expected.x,tip.y+foot.y-expected.y)<1e-9);
  const distances=[];const g=new Proxy({}, {get(){return ()=>g;}}),p=(u,v,z)=>({x:u,y:v-z});
  drawSurfaceMimic(g,p,1000,false,0,1,false,(u,z)=>{distances.push(u);return mimicLashPoint(enemy,pose,u,z,foot);});
  assert.deepEqual(distances,[profile.reach]);
 });});
});
