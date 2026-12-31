import {volumeFogAt} from './volume-distance-fog.js';
import {relayBeaconIntensity} from './relay-visual.js';
import {bodyQuarterTurn,volumeChartAxes} from './volume-chart-art.js';
import {projectVolumeModelVertex,volumeModelPoint} from './volume-building-projection.js';
import {equipmentLightSpecs,equipmentLightState,lightIntensity,emitterFacing} from './lighting-profiles.js';
import {lightPool} from './atmosphere.js';
import {graphicsSettings} from './graphics-settings.js';
import {volumeUnitCenter,gridFaceAt,volumeGridToRadial} from '../shared/simulation/volume-grid.js';
import {planetSurfaceRadius,vadd,vscale,vnorm,vlength,vsub,vdot,volumeDepth} from '../shared/simulation/planet-volume.js';
import {projectPlanetPoint,planetScreenRay} from '../shared/simulation/planet-camera.js';
import {withYaw,project,cameraSettings} from './projection.js';
import {volumeRenderDepth} from './volume-occlusion.js';
import {volumeSurfaceFade,volumeDistanceFade} from './volume-nature-stream.js';
const rgb=c=>[c>>16&255,c>>8&255,c&255].map(n=>n/255);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const raise=(p,z)=>vadd(p,vscale(vnorm(p),z));
const objectKey=p=>p.id??p.kind+':'+p.x+':'+p.y;
function crystalColor(p){
 const v=Math.abs(Math.round(p.x*193+p.y*513)+Math.floor(p.x/32)*7+Math.floor(p.y/32)*13)%17;
 return [0xa7cfe9,0x82d2c4,0xb7d8f4,0xbc99e0,0x92d0c0,0xa6cbea][v%6];
}
function emitterOffset(p,s){const turn=bodyQuarterTurn(p.dir)*Math.PI/180,swap=p.kind==='crate'&&(p.dir??2)%2===1,w=swap?p.h:p.w,h=swap?p.w:p.h;return {x:s.x*w,y:s.y*h,rx:s.x*w*Math.cos(turn)-s.y*h*Math.sin(turn),ry:s.x*w*Math.sin(turn)+s.y*h*Math.cos(turn)};}
// The glow is on the actual model's mounted lens, with the same body
// rotation and explicit world-space height conversion as the mesh shader.
export function volumeEmitterVertex(p,s){const off=emitterOffset(p,s);return [off.rx,off.ry,s.z??0];}
function emitterWorld(w,p,s,ground){
 if(p.view?.gpuMesh&&s.layer==='source'){const axes=p.volumeArtAxes??volumeChartAxes(w,p,ground);if(axes)return volumeModelPoint(ground,axes,volumeEmitterVertex(p,s));}
 const off=emitterOffset(p,s),face=gridFaceAt(p.x,p.y)?.face,n=face&&volumeGridToRadial(p.x+p.w/2+off.rx,p.y+p.h/2+off.ry,face);
 return n?vscale(n,planetSurfaceRadius(w,n)+(vlength(ground)-planetSurfaceRadius(w,ground))+(s.z??0)):raise(ground,s.z??0);
}
function volumeEmitterFacing(p,s,camera){
 if(!s.frontFace)return 1;
 const a=p.volumeArtAxes,projection=p.volumeLastPoint&&projectPlanetPoint(camera,p.volumeLastPoint);
 if(!p.view?.gpuMesh?.physical||!a||!projection)return emitterFacing(s,p.viewYaw??cameraSettings.yaw);
 const t=bodyQuarterTurn(p.dir)*Math.PI/180,n=vnorm(vadd(vscale(a.chartX,-Math.sin(t)),vscale(a.chartY,Math.cos(t)))),ray=planetScreenRay(camera,projection.x,projection.y),u=clamp((-vdot(n,ray.direction)-.057)/.28,0,1);return u*u*(3-2*u);
}
export function attachVolumeLighting(scene,state,anchor){
 const pool=new Map(),w=state.world;let last=-Infinity,emitters=[],terrain=[],revision=-1;
 function refresh(time){
  if(time-last<125&&revision===(state.worldEditRevision??0))return;last=time;revision=state.worldEditRevision??0;
  const position=state.actor.position,depth=volumeDepth(w,position),candidates=[],groundLights=[];
  const add=(p,s,ground,intensity,id,crystal=false)=>{
   const point=emitterWorld(w,p,s,ground),d=vlength(vsub(point,position));if(d>435)return;intensity*=volumeDistanceFade(d,315,435);
   const descriptor={id,p,s,point,intensity,d,crystal};
   if(s.layer==='source')candidates.push(descriptor);
   if(s.layer==='ground'||crystal||s.id==='beacon'||s.id==='bulb'){
    const color=rgb(s.color).map(n=>n*.19),radius=s.layer==='ground'?s.width*.43:crystal?38:52;
    groundLights.push({position:point,strength:crystal?Math.max(.22,intensity*1.35):intensity*.78,color,radius,d:d+(crystal?70:0),p,s});
   }
  };
  if(volumeSurfaceFade(state.cutaway)>.005){
   for(const p of scene.units){if(!p.view?.scene||!p.powered||p.enabled===false)continue;const ground=anchor(p);if(!ground||vlength(vsub(ground,position))>440)continue;const status=equipmentLightState(p);
    for(const s of equipmentLightSpecs(p.kind)){
     if(p.kind==='relay'&&s.id==='mast'&&p.view.gpuMesh)continue; // the physical mast has no detached lamp
     const intensity=lightIntensity(s,status,time,p.x*.016+p.y*.011);if(intensity>.01)add(p,s,ground,intensity,objectKey(p)+':'+s.id);
    }
   }
   for(const p of state.natural.values()){if(p.kind!=='crystal'||!p.view?.scene||p.hp===0)continue;const ground=p.volumeApprox??anchor(p);if(!ground||vlength(vsub(ground,position))>260)continue;
    const s={id:'crystal',color:crystalColor(p),width:38,height:31,x:0,y:0,z:13,layer:'source'};add(p,s,ground,.28,objectKey(p)+':crystal',true);
   }
  }
  emitters=candidates.sort((a,b)=>a.d-b.d).slice(0,35);
  terrain=groundLights.sort((a,b)=>a.d-b.d).slice(0,8);
 }
 state.collectVolumeLights=(time,cave=[])=>{
  if(!graphicsSettings.enabled('lights'))return [];refresh(time);return [...cave,...terrain.map(l=>({...l,strength:l.strength*volumeSurfaceFade(state.cutaway)*(l.p?.kind==='relay'&&l.s?.id.startsWith('beacon')?relayBeaconIntensity(l.p):1)}))].slice(0,8);
 };
 state.drawVolumeLights=(time)=>{
  if(!graphicsSettings.enabled('lights')){for(const r of pool.values()){r.source.setVisible(false);r.scatter.setVisible(false);}return;}
  refresh(time);const active=new Set(),camera=state.camera;
  for(const a of emitters){
   const {p,s,id,point}=a,v=p.view;if(!v?.scene||!v.visible||p.hp===0)continue;
   const facing=volumeEmitterFacing(p,s,camera),off=p.kind==='relay'&&s.id.startsWith('beacon')?relayBeaconIntensity(p):1,alpha=a.intensity*facing*off*v.alpha*(1-volumeFogAt(state,point)*.72);
   if(alpha<.012)continue;const q=projectPlanetPoint(camera,point);if(!q)continue;
   active.add(id);let r=pool.get(id);if(!r){
    const source=lightPool(scene,0,0,s.width,s.height,s.color,0,0,'source').setName('volume-emitter-glow');
    const scatter=lightPool(scene,0,0,s.width,s.height,s.color,0,0,'field').setName('volume-fog-scatter');source.volumeEmitterId=id;scatter.volumeEmitterId=id;r={source,scatter};pool.set(id,r);
   }
   // Source follows the same authored mesh/sprite local frame. The light
   // centre in the atmosphere/terrain remains its real global XYZ emitter.
   const offset=emitterOffset(p,s),yaw=(p.viewYaw??cameraSettings.yaw)*Math.PI/180,pitch=(v.gpuMesh?.pitch??cameraSettings.pitch)*Math.PI/180,roll=v.rotation??0,factor=p.volumeScale?v.scaleX/p.volumeScale.x:q.scale;
   const lx=offset.x*Math.cos(yaw)-offset.y*Math.sin(yaw),ly=(offset.x*Math.sin(yaw)+offset.y*Math.cos(yaw))*Math.sin(pitch)-(s.z??0)*Math.cos(pitch)/Math.SQRT1_2;
   const physical=v.gpuMesh?.physical,xy=physical?projectVolumeModelVertex(physical,volumeEmitterVertex(p,s)):null;
   const sx=v.x+(xy?xy[0]:(lx*Math.cos(roll)-ly*Math.sin(roll)))*factor,sy=v.y+(xy?xy[1]:(lx*Math.sin(roll)+ly*Math.cos(roll)))*factor;
   r.source.setVisible(true).setPosition(sx,sy).setDisplaySize(s.width*factor,s.height*factor).setDepth(v.depth+.22).setAlpha(alpha);
   const fog=state.mistAt?.(point)??0,scattering=clamp((fog+volumeFogAt(state,point)*.16)*alpha*1.15,0,.15);
   r.scatter.setVisible(scattering>.008).setPosition(q.x,q.y).setDisplaySize(s.width*q.scale*1.75,s.height*q.scale*1.48).setDepth(volumeRenderDepth(camera,q,.3)).setAlpha(scattering);
  }
  for(const [id,r] of pool)if(!active.has(id)){r.source.destroy();r.scatter.destroy();pool.delete(id);}
  state.lightMetrics={emitters:pool.size,scattering:[...pool.values()].filter(r=>r.scatter.visible).length,terrain:terrain.length};
 };
 scene.events.once('shutdown',()=>{for(const r of pool.values()){r.source.destroy();r.scatter.destroy();}});
}
