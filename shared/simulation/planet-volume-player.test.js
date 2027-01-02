import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlanetVolume,naturalMouth,planetSurfaceRadius,volumeDepth,vnorm,vadd,vscale,vdot,vlength,vsub} from './planet-volume.js';
import {createVolumePlayer,stepVolumePlayer,volumeCanOccupy,serializeVolumePlayer} from './planet-volume-player.js';
import {planetTangentBasis} from './planet-camera.js';

test('radial walking stays in contact with actual curved terrain, positions and transported camera survive a save',()=>{
 const w=createPlanetVolume(7),p=createVolumePlayer(w);const start=[...p.position];assert.ok(p.grounded);
 for(let i=0;i<120;i++){const old=[...p.position],d=stepVolumePlayer(w,p,{x:0,y:1,yaw:0},50);assert.ok(d<24);assert.ok(volumeCanOccupy(w,p.position));assert.ok(vlength(vsub(p.position,old))<24);assert.ok(Math.abs(vdot(p.frame.up,p.frame.forward))<1e-8);}
 assert.ok(vlength(vsub(p.position,start))>600);assert.ok(p.position[2]<start[2]-40,'actual curved surface');assert.ok(volumeDepth(w,p.position)<16);assert.ok(p.health>95);
 const restored=createVolumePlayer(w,serializeVolumePlayer(p));assert.ok(vlength(vsub(restored.position,p.position))<5);
});
test('radial gravity settles a player on a natural cave floor and does not permit entry into solid rock',()=>{
 const w=createPlanetVolume(7),m=naturalMouth(w),c=m.tunnel.at(-1),up=vnorm(c),p=createVolumePlayer(w,{position:c,forward:[1,0,0]});
 assert.ok(volumeDepth(w,p.position)>150);for(let i=0;i<120;i++)stepVolumePlayer(w,p,{x:0,y:0,yaw:0},50);
 assert.ok(p.grounded);assert.ok(volumeCanOccupy(w,p.position));assert.ok(volumeDepth(w,p.position)>180);
 for(let i=0;i<90;i++)stepVolumePlayer(w,p,{x:0,y:1,yaw:0},50);
 assert.ok(volumeCanOccupy(w,p.position));assert.ok(p.position.every(Number.isFinite));
});
test('starter cave has an actual walkable slope in both directions across seeds',()=>{
 for(const seed of [7,54,10000]){
  const w=createPlanetVolume(seed),p=createVolumePlayer(w),m=w.mouth;
  const walk=(goal,tolerance=15)=>{
   for(let i=0;i<600;i++){
    const d=vsub(goal,p.position),h=vsub(d,vscale(p.frame.up,vdot(d,p.frame.up)));
    if(vlength(h)<tolerance)return;
    const length=vlength(h);
    stepVolumePlayer(w,p,{x:vdot(h,p.frame.right)/length,y:vdot(h,p.frame.forward)/length},32);
   }
   assert.fail('stuck seed '+seed+' depth '+volumeDepth(w,p.position)+' pos '+p.position+' target '+goal);
  };
  walk(m.approach);
  for(const target of m.tunnel.slice(1))walk(target);
  for(let i=0;i<30;i++)stepVolumePlayer(w,p,{},32);
  assert.ok(volumeDepth(w,p.position)>160);
  for(const target of m.tunnel.slice(0,-1).reverse())walk(target);
  walk(m.approach);
  assert.ok(volumeDepth(w,p.position)<28,'exit to same actual surface');
 }
});
test('a player can actually circumnavigate the compact globe on foot without a coordinate wrap or teleport',()=>{
 for(const seed of [7,54,10000]){
  const w=createPlanetVolume(seed);
  // Pick a walkable great circle rather than deliberately falling into one
  // of the new natural entrances. The actor never changes charts or teleports.
  const routes=Array.from({length:180},(_,i)=>[Math.cos(i*Math.PI/180),Math.sin(i*Math.PI/180),0]).map(h=>({h,clear:Math.min(...w.entrances.flatMap(m=>m.tunnel.slice(0,3).map(p=>Math.abs(vdot(p,[-h[1],h[0],0])))))}));
  const forward=routes.sort((a,b)=>b.clear-a.clear)[0].h;
  assert.ok(forward);const p=createVolumePlayer(w,{forward}),start=[...p.position];let closest=Infinity,south=false,maxStep=0;
  for(let i=0;i<1650;i++){
   const distance=stepVolumePlayer(w,p,{y:1,x:0},50);maxStep=Math.max(maxStep,distance);
   if(p.position[2]<-w.radius*.95)south=true;
   if(south&&p.travel>18000)closest=Math.min(closest,vlength(vsub(start,p.position)));
  }
  assert.ok(south);assert.ok(closest<12,'return to actual outpost on seed '+seed);assert.ok(maxStep<25,'no teleport');assert.ok(p.health>95);
 }
});
test('multiple natural mouths scattered over the planet enter the same volume and a remote one is walkable both ways',()=>{
 const w=createPlanetVolume(7);assert.ok(w.entrances.length>=12);
 const m=w.entrances.find(e=>e.index>0&&e.radial[2]<0),p=createVolumePlayer(w,{position:vadd(m.approach,vscale(vnorm(m.approach),5))});
 assert.ok(vlength(vsub(p.position,m.approach))<25);
 const walk=goal=>{
  for(let i=0;i<800;i++){const d=vsub(goal,p.position),h=vsub(d,vscale(p.frame.up,vdot(d,p.frame.up)));if(vlength(h)<17)return;
   const length=vlength(h);stepVolumePlayer(w,p,{x:vdot(h,p.frame.right)/length,y:vdot(h,p.frame.forward)/length},32);}
  assert.fail('remote mouth blocked at '+volumeDepth(w,p.position));
 };
 for(const point of m.tunnel.slice(1))walk(point);
 assert.ok(volumeDepth(w,p.position)>120);
 for(const point of m.tunnel.slice(0,-1).reverse())walk(point);
 walk(m.approach);assert.ok(volumeDepth(w,p.position)<28);
});
test('aim can stay fixed independently of locomotion for a short attack animation',()=>{
 const w=createPlanetVolume(7),p=createVolumePlayer(w),start=[...p.position],aim=[...p.facingWorld];
 for(let i=0;i<5;i++)stepVolumePlayer(w,p,{x:1,y:0,preserveFacing:true},50);
 assert.ok(vlength(vsub(p.position,start))>15);assert.ok(vdot(p.facingWorld,aim)>.98);
 stepVolumePlayer(w,p,{x:1,y:0},50);assert.ok(Math.abs(vdot(p.facingWorld,aim))<.2);
});

test('three new starter cave branches physically walk, loop, descend and return on three seeds',()=>{
 for(const seed of [7,54,10000]){
  const w=createPlanetVolume(seed),p=createVolumePlayer(w),m=w.mouth;
  assert.deepEqual(m.branches.map(b=>b.id),['loop','side','deep']);
  const walk=(goal,tol=15)=>{for(let i=0;i<850;i++){const d=vsub(goal,p.position),h=vsub(d,vscale(p.frame.up,vdot(d,p.frame.up))),l=vlength(h);if(l<tol)return;stepVolumePlayer(w,p,{x:vdot(h,p.frame.right)/l,y:vdot(h,p.frame.forward)/l},32);}assert.fail('stuck '+seed+' '+JSON.stringify([p.position,goal]));};
  for(const target of [m.approach,...m.tunnel.slice(1,4)])walk(target);
  let maxDepth=0;
  for(const b of m.branches){const toIndex=m.tunnel.findIndex(v=>v===b.path[0]);assert.ok(toIndex>=3);
   for(const target of m.tunnel.slice(3,toIndex+1))walk(target);
   for(const target of b.path.slice(1))walk(target);
   const endDepth=volumeDepth(w,p.position);maxDepth=Math.max(maxDepth,endDepth);
   if(b.id==='deep')assert.ok(endDepth>425,'actual lower chamber, not a shallow side cut');
   for(const target of b.path.slice(0,-1).reverse())walk(target);
   for(const target of m.tunnel.slice(3,toIndex).reverse())walk(target);
  }
  for(const target of [...m.tunnel.slice(0,3).reverse(),m.approach])walk(target);
  assert.ok(volumeDepth(w,p.position)<28&&maxDepth>425&&p.health===100,'same continuous walkable world');
 }
});

import {createVolumeCollisionIndex,physicalVolumeGridGround,radialToVolumeGrid,volumeDistanceToFootprint,VOLUME_GRID_SIZE} from './volume-grid.js';
import {startVolumeUnits} from './volume-surface.js';
import {unit} from './factory.js';
// Physical start and screen-right heading aimed diagonally into a real
// building footprint. Only D is held; camera-axis splitting cannot solve it.
function collisionActor(w,core,x,y,dx,dy,faceHint='pz'){
 w.collideActor=createVolumeCollisionIndex(w,[core]);const ground=physicalVolumeGridGround(w,x,y,{accurate:true,faceHint}),p=createVolumePlayer(w,{position:vadd(ground,vscale(vnorm(ground),3))}),target=physicalVolumeGridGround(w,x+dx,y+dy,{accurate:true,faceHint}),delta=vsub(target,p.position),heading=vnorm(vsub(delta,vscale(p.frame.up,vdot(delta,p.frame.up)))),yaw=Math.atan2(vdot(heading,p.frame.forward),vdot(heading,p.frame.right));
 assert.ok(vlength(vsub(p.position,ground))<6,'fixture starts at actual ground beside object');return {p,yaw};
}
function advanceRight(w,p,yaw,steps){for(let i=0;i<steps;i++){const old=[...p.position];stepVolumePlayer(w,p,{x:1,y:0,yaw},50);assert.ok(volumeCanOccupy(w,p.position),'no penetration on swept slide');const delta=vsub(p.position,old),up=vnorm(old);assert.ok(vlength(vsub(delta,vscale(up,vdot(delta,up))))<12.5&&Math.abs(vdot(delta,up))<15,'bounded horizontal rate and normal step height');}}
test('single right key slides along each actual core edge at oblique camera yaws on a sphere',()=>{
 for(const [side,xOffset,yOffset,dx,dy,axis,sign] of [['north',32,-11,80,60,'x',1],['south',96,139,-80,-60,'x',-1],['west',-11,32,60,80,'y',1],['east',139,96,-60,-80,'y',-1]]){
  const w=createPlanetVolume(7),core=startVolumeUnits(unit).find(p=>p.kind==='relay'),{p,yaw}=collisionActor(w,core,core.x+xOffset,core.y+yOffset,dx,dy),start=radialToVolumeGrid(p.position);advanceRight(w,p,yaw,10);const end=radialToVolumeGrid(p.position);
  assert.ok((end[axis]-start[axis])*sign>60,side+' real tangent advance');assert.ok(volumeDistanceToFootprint(p.position,core,w.radius)>=8.999,side+' actual closest footprint separation');
 }
});
test('head-on collision does not invent sideways movement and corner cannot tunnel into core',()=>{
 for(const corner of [false,true]){const w=createPlanetVolume(7),core=startVolumeUnits(unit).find(p=>p.kind==='relay'),{p,yaw}=collisionActor(w,core,core.x+(corner?-11:64),core.y-11,corner?60:0,60),old=[...p.position];advanceRight(w,p,yaw,12);assert.ok(vlength(vsub(p.position,old))<12,'head-on/corner direct push stays blocked');assert.ok(volumeDistanceToFootprint(p.position,core,w.radius)>=8.999);}
});
test('the same tangential footprint contact works from the neighbouring canonical chart',()=>{
 const w=createPlanetVolume(7),core={...unit('relay',VOLUME_GRID_SIZE-128,VOLUME_GRID_SIZE/2-64),volumeGrid:true},x=VOLUME_GRID_SIZE+22,y=core.y+32,{p,yaw}=collisionActor(w,core,x,y,-80,80),start=[...p.position];assert.notEqual(radialToVolumeGrid(start).face,'pz');advanceRight(w,p,yaw,8);assert.ok(vlength(vsub(p.position,start))>25);assert.ok(volumeDistanceToFootprint(p.position,core,w.radius)>=8.999);
});

test('curved narrow excavated passage remains traversable both ways without shrinking the capsule',async()=>{
 const {excavateVolume}=await import('./planet-volume.js'),{raycastVolume}=await import('./planet-volume-mesh.js');const w=createPlanetVolume(117167442),n=vnorm([-.19,.11,1]),r=planetSurfaceRadius(w,n),base=vscale(n,r),f=planetTangentBasis(n),centers=[];
 for(let i=0;i<=12;i++){const offset=vadd(vscale(f.forward,27*i),vscale(f.right,45*Math.sin(i*.13*3.2))),nn=vnorm(vadd(base,offset)),height=planetSurfaceRadius(w,nn),center=vscale(nn,height-8-i*8);centers.push(center);assert.ok(excavateVolume(w,center,28).changed>0);}
 const points=centers.map(c=>{const n=vnorm(c),h=raycastVolume(w,c,vscale(n,-1),80);assert.ok(h);return [2,4,6,8,10,12,16,20,24].map(z=>vadd(h.point,vscale(n,z))).find(p=>volumeCanOccupy(w,p));});assert.ok(points.every(Boolean));const a=createVolumePlayer(w,{position:points[0]});let deepest=0;
 for(const goal of [...points.slice(1),...points.slice(0,-1).reverse()]){let arrived=false;for(let j=0;j<180;j++){const d=vsub(goal,a.position),up=a.frame.up,flat=vsub(d,vscale(up,vdot(d,up)));if(vlength(flat)<7){arrived=true;break;}const x=vdot(flat,a.frame.right),y=vdot(flat,a.frame.forward),len=Math.hypot(x,y);stepVolumePlayer(w,a,{x:x/len,y:y/len,yaw:0,jump:j>20&&j%30===0},16.67);deepest=Math.max(deepest,volumeDepth(w,a.position));assert.ok(volumeCanOccupy(w,a.position));}assert.ok(arrived,'real collision permits the complete return route');}assert.ok(deepest>100&&volumeDepth(w,a.position)<45);
});
