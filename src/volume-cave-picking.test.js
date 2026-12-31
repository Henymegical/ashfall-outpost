import test from 'node:test';
import assert from 'node:assert/strict';
import {VOLUME_DIG_REACH,createPlanetVolume,vadd,vsub,vscale,vnorm,vlength} from '../shared/simulation/planet-volume.js';
import {createVolumePlayer} from '../shared/simulation/planet-volume-player.js';
import {makePlanetCamera,planetScreenRay,projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
import {pickCaveRock,roofRayEntry,roofSignedHeight} from './volume-cave-picking.js';

test('visual roof crossing exactly matches the curved and sloped cut',()=>{
 const w=createPlanetVolume(7),actor=createVolumePlayer(w,{position:w.mouth.tunnel.at(-1)}),camera=makePlanetCamera(actor.position,actor.frame,{yaw:-Math.PI/6,pitch:Math.PI/4,distance:580,perspective:.16}),section={center:actor.position,height:40,slope:vscale(actor.frame.forward,.15),rear:actor.frame.forward};
 for(const dx of [-180,-60,0,60,180])for(const dy of [-90,0,90]){const ray=planetScreenRay(camera,camera.width/2+dx,camera.height/2+dy),entry=roofRayEntry(ray,section);assert.ok(entry);assert.ok(Math.abs(roofSignedHeight(entry.point,section))<.001);}
});
test('cave pointer targets real reachable rock with the same authoritative drill ray in every camera yaw',()=>{
 const w=createPlanetVolume(7),actor=createVolumePlayer(w,{position:w.mouth.tunnel.at(-1)}),head=vadd(actor.position,vscale(actor.frame.up,16));
 let count=0;
 for(const yaw of [-Math.PI/6,Math.PI/3,Math.PI*5/6,Math.PI*4/3]){
  const camera=makePlanetCamera(actor.position,actor.frame,{yaw,pitch:Math.PI/4,distance:580,perspective:.16}),section={center:actor.position,height:40};let found=0;
  for(let y=-68;y<=68;y+=12)for(let x=-92;x<=92;x+=12){
   const pointer={x:camera.width/2+x,y:camera.height/2+y},hit=pickCaveRock(w,actor,camera,pointer,section);
   if(!hit?.reachable)continue;const authority=raycastVolume(w,head,hit.direction,VOLUME_DIG_REACH);assert.ok(authority&&vlength(vsub(authority.point,hit.point))<.03);assert.ok(vlength(vsub(vsub(hit.point,vscale(hit.normal,12)),actor.position))<=VOLUME_DIG_REACH);
   const screen=projectPlanetPoint(camera,hit.point);assert.ok(Math.hypot(screen.x-pointer.x,screen.y-pointer.y)<26);found++;count++;
  }
  assert.ok(found>0,'each camera yaw must have selectable physical rock');
 }
 assert.ok(count>16);
});
test('a hidden or distant face cannot silently become an unrelated excavation',()=>{
 const w=createPlanetVolume(7),actor=createVolumePlayer(w,{position:w.mouth.tunnel.at(-1)}),camera=makePlanetCamera(actor.position,actor.frame,{yaw:0,pitch:Math.PI/4,distance:580,perspective:.16}),section={center:actor.position,height:40};
 const far=pickCaveRock(w,actor,camera,{x:40,y:40},section);assert.ok(!far||far.reachable===false);
 const hidden=pickCaveRock(w,actor,camera,{x:camera.width/2,y:camera.height/2},section,{isVisible:()=>false});assert.equal(hidden,null);
});

test('connected variable-height cave cut allows real reachable pick targets in all four camera yaws',async()=>{
 const {meshVolumeSection}=await import('../shared/simulation/planet-volume-mesh.js');
 const {sectionApertureVisible}=await import('../shared/simulation/volume-section-connectivity.js');
 const w=createPlanetVolume(7),actor=createVolumePlayer(w,{position:[806.9029356100846,129.46499632844086,2672.481189313925]}),mesh=meshVolumeSection(w,actor.position,26,{radius:512,step:16}),section={center:actor.position,height:26,aperture:mesh.aperture};
 assert.ok(mesh.connectivity.walkable>100&&mesh.connectivity.span>150);
 for(const yaw of [-Math.PI/6,Math.PI/3,Math.PI*5/6,Math.PI*4/3]){
  const camera=makePlanetCamera(actor.position,actor.frame,{yaw,pitch:Math.PI/3,distance:580,perspective:.16,zoom:.95});let count=0;
  for(let y=-72;y<=72;y+=12)for(let x=-84;x<=84;x+=12){
   const pointer={x:640+x,y:400+y},hit=pickCaveRock(w,actor,camera,pointer,section,{isVisible:p=>sectionApertureVisible(mesh.aperture,camera.eye,p)});
   if(!hit?.reachable)continue;const authority=raycastVolume(w,vadd(actor.position,vscale(actor.frame.up,16)),hit.direction,VOLUME_DIG_REACH);assert.ok(authority&&vlength(vsub(authority.point,hit.point))<.03);count++;
  }
  assert.ok(count>10,'each yaw has real reachable rock faces');
 }
});
