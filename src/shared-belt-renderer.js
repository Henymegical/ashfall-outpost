import {beltTrack,beltCargoKey,paintBeltCargoArt} from './primitives.js';
import {PixelBrush,pixelImage,PIXEL_SIZE} from './pixel-brush.js';
import {beltTrackPoint} from './belt-track-geometry.js';
import {withYaw,project,basis} from './projection.js';
import {projectVolumeModelVertex,warpVolumeBeltPoint,volumeModelPoint} from './volume-building-projection.js';

import {projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {bindVolumeSurfaceDepthSprite} from './volume-surface-depth.js';

const caches=new WeakMap(),STEP=PIXEL_SIZE,OX=Math.ceil(38/STEP),OY=Math.ceil(34/STEP),WIDTH=OX*2,HEIGHT=OY*2;
const shape=p=>p.dir+':'+(p.inDir??p.dir);
const keyFor=(p,layer)=>'belt-live-'+layer+'-'+shape(p)+'-'+Number(Boolean(p.powered));
export const sharedBeltPhase=(time,powered)=>powered?Math.floor(Math.max(0,time)/33)*33:0;
function cacheFor(scene){let c=caches.get(scene);if(!c){c={entries:new Map(),paints:0,uploads:0};caches.set(scene,c);}return c;}
function painter(ctx,p,yaw,phase,layer){
 ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,WIDTH,HEIGHT);ctx.translate(OX,OY);
 const brush=new PixelBrush({fillStyle(color,alpha){ctx.fillStyle='#'+color.toString(16).padStart(6,'0');ctx.globalAlpha=alpha;},fillRect(a,b,w,h){ctx.fillRect(Math.round(a/STEP),Math.round(b/STEP),Math.round(w/STEP),Math.round(h/STEP));}},STEP);
 withYaw(yaw,()=>beltTrack(brush,{dir:p.dir,inDir:p.inDir,powered:p.powered,animTime:phase},0,{noCargo:true,slatsOnly:layer==='slats'}));ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;
}
export function sharedBeltTexture(scene,p,yaw,time,layer='full'){
 const c=cacheFor(scene),key=keyFor(p,layer);let entry=c.entries.get(key);
 if(!entry){const texture=scene.textures.createCanvas(key,WIDTH,HEIGHT);texture.setFilter(1);entry={texture,yaw:NaN,phase:-1};c.entries.set(key,entry);}
 const phase=sharedBeltPhase(time,p.powered);
 if(entry.yaw!==yaw||entry.phase!==phase){painter(entry.texture.context,p,yaw,phase,layer);entry.texture.refresh();entry.yaw=yaw;entry.phase=phase;c.paints++;c.uploads++;}
 return {key,texture:entry.texture};
}
export function createSharedBeltView(scene,p,yaw,time,reuse=null,layer='full'){
 const {key}=sharedBeltTexture(scene,p,yaw,time,layer);
 const view=reuse??scene.add.image(0,0,key);
 if(view.texture?.key!==key)view.setTexture(key);
 if(!reuse)view.setScale(STEP);
 view.setOrigin(OX/WIDTH,OY/HEIGHT);
 return view;
}
export function beltRenderMetrics(scene){const c=cacheFor(scene);return {textures:c.entries.size,paints:c.paints,uploads:c.uploads,pixels:c.entries.size*WIDTH*HEIGHT};}
export function beltCargoOffset(p,yaw,elapsed=p.elapsed,pitch=null,roll=0,physical=null){
 const [x,y,z]=beltTrackPoint(p.dir,p.inDir??p.dir,Math.max(0,Math.min(1,elapsed/900)),0,8);
 if(physical){const [a,b]=projectVolumeModelVertex(physical,[x,y,z]);return {x:a,y:b};}
 if(pitch===null){const q=withYaw(yaw,()=>project(x,y));return {x:q.x,y:q.y-z};}
 const {c,s}=basis(yaw),t=pitch*Math.PI/180,dx=x*c-y*s,dy=(x*s+y*c)*Math.sin(t)-z*Math.cos(t)/Math.SQRT1_2;
 return {x:dx*Math.cos(roll)-dy*Math.sin(roll),y:dx*Math.sin(roll)+dy*Math.cos(roll)};
}
export function updateSharedBeltCargo(scene,p,yaw,factor=1,elapsed=p.elapsed,base=p.view){
 const cargo=beltCargoKey(p);if(!cargo){p.cargoView?.setVisible(false);return null;}
 let v=p.cargoView,key='belt-cargo-'+cargo;
 if(!v||v.texture.key!==key){v=p.cargoView=pixelImage(scene,key,0,0,-12,-12,12,12,g=>paintBeltCargoArt(g,cargo,{x:0,y:0}),v??null);}
 const direct=base?.volumeDirectBelt,state=scene.volumePlanet;
 if(direct&&state?.camera){
   const local=beltTrackPoint(p.dir,p.inDir??p.dir,Math.max(0,Math.min(1,elapsed/900)),0,8.30),point=volumeModelPoint(direct.point,direct.axes,local,1),q=projectPlanetPoint(state.camera,point);
   if(q){v.setVisible(Boolean(base.visible)).setRotation(0).setPosition(q.x,q.y).setScale(STEP*q.scale).setDepth((base.depth??0)+.2).setAlpha(base.alpha??1);bindVolumeSurfaceDepthSprite(v,state,point,direct.axes.up,q);return v;}
 }
 if(v.volumeSurfaceDepthBound)v.volumeSurfaceDepthInput=null;
 const physical=base?.gpuMesh?.physical??null;
 const offset=beltCargoOffset(p,yaw,elapsed,base?.gpuMesh?.pitch??null,base?.rotation??0,physical);const [x,y]=warpVolumeBeltPoint(base?.volumeBeltWarp,offset.x,offset.y);
 v.setVisible(Boolean(base?.visible)).setRotation(base?.rotation??0).setPosition(base.x+x*factor,base.y+y*factor).setScale(STEP*factor).setDepth((base.depth??0)+.2).setAlpha(base.alpha??1);return v;
}
