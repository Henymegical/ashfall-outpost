import {test} from 'node:test';import assert from 'node:assert/strict';
import {createPlanetVolume,vlength,vsub,vnorm,vdot} from '../shared/simulation/planet-volume.js';
import {physicalVolumeGridGround,volumePlacementLevel} from '../shared/simulation/volume-grid.js';
import {makePlanetCamera,planetTangentBasis,projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {volumeChartAxes,volumeArtGroup} from './volume-chart-art.js';
import {volumeModelRayDistance,volumeBuildingProjection,projectVolumeModelVertex,volumeModelPoint,volumeBeltWarp,volumeBeltSlopeBand,warpVolumeBeltPoint,unwarpVolumeBeltPoint,sameVolumeBuildingProjection,updateVolumeDirectBeltPose,resolveVolumeDirectProjection} from './volume-building-projection.js';
import {beltTrackPoint} from './belt-track-geometry.js';
const world=createPlanetVolume(7),ground=(x,y)=>physicalVolumeGridGround(world,x,y,{accurate:true}),center=p=>ground(p.x+p.w/2,p.y+p.h/2);
const camera=(target,yaw,pitch,zoom=1)=>makePlanetCamera(target,planetTangentBasis(target),{yaw,pitch,distance:580,perspective:.16,near:-600,zoom});
test('physical mesh projection matches planet camera on all six chart faces, seam, and low/high orbit',()=>{
 for(const [x,y] of [[3072,2976],[11264,3072],[19456,3072],[3072,11264],[11264,11264],[19456,11264],[6048,3040]]){
  const p={kind:'furnace',x,y,w:64,h:64},o=center(p),axes=volumeChartAxes(world,p,o);
  for(const yaw of [-.52,1.05,2.62,4.19])for(const pitch of [.14,.48,.785,1.48]){
   const cam=camera(o,yaw,pitch,1.3),q=projectPlanetPoint(cam,o),proj=volumeBuildingProjection(cam,o,axes);
   for(const v of [[-32,-32,0],[-32,32,0],[32,-32,0],[32,32,0],[10,-10,59],[0,0,90]]){
    const [dx,dy]=projectVolumeModelVertex(proj,v),actual=projectPlanetPoint(cam,volumeModelPoint(o,axes,v));assert.ok(actual);assert.ok(Math.hypot(q.x+dx*q.scale-actual.x,q.y+dy*q.scale-actual.y)<1e-8,'same world vertex');
   }
   // +Y is the actual increasing chart y, not a reflected copy of it.
   const [dx,dy]=projectVolumeModelVertex(proj,[0,16,0]),actual=projectPlanetPoint(cam,ground(x+32,y+48));assert.ok(dx*(actual.x-q.x)+dy*(actual.y-q.y)>0);
  }
 }
});
test('a legal steep belt uses the actual support plane of its four ground corners',()=>{
 const p={kind:'belt',x:2688,y:2720,w:32,h:32},o=center(p),axes=volumeChartAxes(world,p,o,{terrain:true,accurate:true});
 assert.ok(volumePlacementLevel(world,p));assert.ok(vdot(axes.up,vnorm(o))<.96,'natural slope exceeds 16 degrees');
 for(const dir of [0,1,2,3]){const v=beltTrackPoint(dir,dir,1,0,0),pos=volumeModelPoint(o,axes,v,1),actual=ground(p.x+16+v[0],p.y+16+v[1]);assert.ok(vlength(vsub(pos,actual))<4.5,'same physical endpoint');}
});
test('shared shallow belt warp maps real corners within one world unit and round-trips picking',()=>{
 const p={kind:'belt',x:3072,y:2976,w:32,h:32},o=center(p),axes=volumeChartAxes(world,p,o,{terrain:true,accurate:true}),group=volumeArtGroup(p),ref={kind:'belt',x:group.x,y:group.y,w:group.size,h:group.size},r=center(ref),ga=volumeChartAxes(world,ref,r,{terrain:true,accurate:true});
 let shared=0;for(const yaw of [-.52,1.05,2.62,4.19]){const cam=camera(o,yaw,.785),reference=volumeBuildingProjection(cam,r,ga,1),local=volumeBuildingProjection(cam,o,axes,1),m=volumeBeltWarp(reference,local);if(!m)continue;shared++;
  for(const v of [[-16,-16,0],[16,16,0],[16,-16,0],[-16,16,0],[0,0,6]]){const [x,y]=projectVolumeModelVertex(reference,v),[xx,yy]=warpVolumeBeltPoint(m,x,y),[tx,ty]=projectVolumeModelVertex(local,v),[ix,iy]=unwarpVolumeBeltPoint(m,xx,yy);assert.ok(Math.hypot(ix-x,iy-y)<1e-9);assert.ok(Math.hypot(xx-tx,yy-ty)<(v[2]?1.5:.61));}
 }assert.ok(shared>=2,'flat neighbouring tracks can share');
});
test('grazing near-singular reference declines warp and always uses exact projection',()=>{
 const reference={x:[1,0,0],y:[0,.01,-1],depth:[0,1,0],w:[0,0,0]},local={...reference,y:[0,.6,-1]};assert.equal(volumeBeltWarp(reference,local),null);assert.ok(sameVolumeBuildingProjection(reference,reference));assert.equal(sameVolumeBuildingProjection(reference,local),false);
});
test('large natural factory reuses bounded shared slope-band textures without losing ground-plane accuracy',()=>{
 const o=ground(3072,3072),cam=camera(o,0,.785),groups=new Map(),used=new Set();let legal=0,exact=0;
 for(let x=2560;x<3584;x+=32)for(let y=2560;y<3584;y+=32){const p={kind:'belt',x,y,w:32,h:32};if(!volumePlacementLevel(world,p))continue;legal++;const pos=center(p),axes=volumeChartAxes(world,p,pos,{terrain:true,accurate:true}),local=volumeBuildingProjection(cam,pos,axes,1),g=volumeArtGroup(p);if(!groups.has(g.variant)){const ref={kind:'belt',x:g.x,y:g.y,w:g.size,h:g.size},point=center(ref),ga=volumeChartAxes(world,ref,point,{terrain:true,accurate:true});groups.set(g.variant,{point,axes:ga,projection:volumeBuildingProjection(cam,point,ga,1)});}
  const r=groups.get(g.variant);if(volumeBeltWarp(r.projection,local)){used.add(g.variant);continue;}const band=volumeBeltSlopeBand(r,axes);if(volumeBeltWarp(volumeBuildingProjection(cam,band.point,band.axes,1),local))used.add(g.variant+':'+band.id);else {exact++;used.add(x+':'+y);}
 }
 assert.ok(legal>900);assert.ok(exact<legal*.05,`${exact} exact / ${legal} legal`);assert.ok(used.size<legal*.3,`${used.size} projection textures / ${legal} belts`);
});

test('rigid click ray uses physical skewed chart axes and returns nearest solid world distance',()=>{
 const axes={chartX:[1.2,.3,0],chartY:[.2,.9,0],up:[0,0,1]},at=[15,25,30];
 const tri=(z)=>new Float32Array([-8,-8,z,1,1,1,1,8,-8,z,1,1,1,1,0,8,z,1,1,1,1]);
 assert.ok(Math.abs(volumeModelRayDistance(at,axes,[tri(0),tri(7)],{origin:[15,25,70],direction:[0,0,-1]})-(40-7*Math.SQRT2))<1e-5);
 assert.equal(volumeModelRayDistance(at,axes,[tri(0)],{origin:[100,100,70],direction:[0,0,-1]}),null);
 assert.equal(volumeModelRayDistance(at,axes,[tri(0)],{origin:[15,25,70],direction:[0,0,1]}),null);
});

test('direct belt screen projection is deferred, exact on demand, and invalidated on rotation or new support',()=>{
 const p={kind:'belt',x:2688,y:2720,w:32,h:32},o=center(p),axes=volumeChartAxes(world,p,o,{terrain:true,accurate:true});
 const c1=camera(o,0,.785),c2=camera(o,1.3,.3);
 const pose=updateVolumeDirectBeltPose(null,c1,o,axes,0,1,true);
 assert.equal(pose.physical,null);assert.equal(pose.projected,null);
 const projected=resolveVolumeDirectProjection(pose);assert.deepEqual(projected,volumeBuildingProjection(c1,o,axes,1));
 assert.equal(resolveVolumeDirectProjection(pose),projected);
 pose.projected=[1];pose.model={vertices:[1]};
 assert.equal(updateVolumeDirectBeltPose(pose,c2,o,axes,2,2,false),pose);
 assert.equal(pose.physical,null);assert.equal(pose.projected,null);assert.equal(pose.model,null);
 const rotated=resolveVolumeDirectProjection(pose);assert.deepEqual(rotated,volumeBuildingProjection(c2,o,axes,1));assert.notDeepEqual(rotated,projected);
});
test('a direct belt uses its rendered 0.30-unit lift and physical support axis for pointer-ray depth',async()=>{
 const {buildingMeshModel}=await import('./building-mesh-models.js');
 const p={kind:'belt',x:2688,y:2720,w:32,h:32},o=center(p),axes=volumeChartAxes(world,p,o,{terrain:true,accurate:true});
 const model=buildingMeshModel('belt',32,32,{dir:0,inDir:0,animated:true,bodyOnly:true});
 const point=o.map((x,i)=>x+axes.up[i]*.30),ray={origin:point.map((x,i)=>x+axes.up[i]*40+axes.chartX[i]*9),direction:axes.up.map(x=>-x)};
 const d=volumeModelRayDistance(point,axes,[model.vertices],ray,1);
 assert.ok(d!==null&&d>0&&d<=40);
 const miss={...ray,origin:ray.origin.map((x,i)=>x+axes.chartX[i]*100)};
 assert.equal(volumeModelRayDistance(point,axes,[model.vertices],miss,1),null);
});


test('lazy rigid projection preserves exact height exaggeration and is shared by interactions and lights',()=>{
 const point=[0,0,3072],axes={chartX:[1,0,0],chartY:[0,1,0],up:[0,0,1]},camera={eye:[0,-400,3472],view:[0,Math.SQRT1_2,-Math.SQRT1_2],right:[1,0,0],up:[0,Math.SQRT1_2,Math.SQRT1_2],near:3,far:4300,distance:580,perspective:.16,scale:768,width:1280,height:800};const pose={camera,point,axes,heightScale:Math.SQRT2,physical:null};const expected=volumeBuildingProjection(camera,point,axes,Math.SQRT2);assert.deepEqual(resolveVolumeDirectProjection(pose),expected);assert.equal(resolveVolumeDirectProjection(pose),pose.physical);assert.notDeepEqual(expected,volumeBuildingProjection(camera,point,axes,1));
});
