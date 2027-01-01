import {createVolumeLampShadowCache} from './volume-lamp-shadow-cache.js';
import {bindVolumeSurfaceDepthSprite} from './volume-surface-depth.js';
import {applyVolumeImageFog} from './volume-fog-pipeline.js';
import {volumeFogAt} from './volume-distance-fog.js';
import {relayBeaconIntensity} from './relay-visual.js';
import {bodyQuarterTurn,volumeChartAxes} from './volume-chart-art.js';
import {projectVolumeModelVertex,volumeModelPoint,resolveVolumeDirectProjection} from './volume-building-projection.js';
import {equipmentLightSpecs,equipmentLightState,lightIntensity,emitterFacing} from './lighting-profiles.js';
import {lightPool} from './atmosphere.js';
import {graphicsSettings} from './graphics-settings.js';
import {volumeUnitCenter,gridFaceAt,volumeGridToRadial} from '../shared/simulation/volume-grid.js';
import {planetSurfaceRadius,vadd,vscale,vnorm,vlength,vsub,vdot,volumeDepth} from '../shared/simulation/planet-volume.js';
import {projectPlanetPoint,planetScreenRay} from '../shared/simulation/planet-camera.js';
import {withYaw,project,cameraSettings} from './projection.js';
import {volumeRenderDepth} from './volume-occlusion.js';
import {volumeExteriorFade,volumeDistanceFade,volumeNatureOpacity} from './volume-nature-stream.js';
import {volumeEmissionArt} from './volume-emissive-art.js';
import {surfaceLightFrame} from './volume-surface-light-field.js';
import {createAsyncSurfaceLightField} from './volume-surface-light-async.js';
const rgb=c=>[c>>16&255,c>>8&255,c&255].map(n=>n/255);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const raise=(p,z)=>vadd(p,vscale(vnorm(p),z));
const objectKey=p=>p.id??p.kind+':'+p.x+':'+p.y;
function crystalColor(p){
 const key=p.view?.texture?.key??'';if(p.kind==='tree')return 0xb9c7a6;if(key.includes('amethyst'))return 0xe7b9fa;if(key.includes('glass')||key.includes('quartz'))return 0xc4def6;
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
 if(!(resolveVolumeDirectProjection(p.view?.volumeRigidPose)??p.view?.gpuMesh?.physical)||!a||!projection)return emitterFacing(s,p.viewYaw??cameraSettings.yaw);
 const t=bodyQuarterTurn(p.dir)*Math.PI/180,n=vnorm(vadd(vscale(a.chartX,-Math.sin(t)),vscale(a.chartY,Math.cos(t)))),ray=planetScreenRay(camera,projection.x,projection.y),u=clamp((-vdot(n,ray.direction)-.057)/.28,0,1);return u*u*(3-2*u);
}
export function attachVolumeLighting(scene,state,anchor){
 const pool=new Map(),templates=new Map(),w=state.world,field=createAsyncSurfaceLightField(),lampShadows=createVolumeLampShadowCache(w);let last=-Infinity,emitters=[],revision=-1,frame=null,frameAnchor=null,enabledBefore=false,fieldMs=0,maskMs=0;
 // The immutable crystal sprite is the emission mask. Cache each authored
 // variant once (including origin), then batch identical light textures.
 function template(v){
  const key=v.texture.key;if(templates.has(key))return templates.get(key);
  const src=v.texture.getSourceImage(),ctx=src?.getContext?.('2d');if(!ctx){templates.set(key,null);return null;}
  const started=performance.now(),art=volumeEmissionArt(ctx.getImageData(0,0,src.width,src.height).data,src.width,src.height,{threshold:key.startsWith('tree')?.69:.57});maskMs+=performance.now()-started;if(!art.energy){templates.set(key,null);return null;}
  const texKey='exostratum-emissive-'+key;let tex=scene.textures.exists(texKey)?scene.textures.get(texKey):null;
  if(!tex){tex=scene.textures.createCanvas(texKey,art.width,art.height);const data=tex.context.createImageData(art.width,art.height);data.data.set(art.rgba);tex.context.putImageData(data,0,0);tex.refresh();tex.setFilter(0);}
  const result={key:texKey,width:art.width,height:art.height,pad:art.pad,color:art.color,centroid:art.centroid};templates.set(key,result);return result;
 }
 function crystalIntensity(p,d){const n=performance.now(),retiring=p.volumeRetireAnchor!==undefined,life=retiring?p.view?.alpha??0:volumeNatureOpacity(n-(p.volumeBorn??n-1000),d,state.natureRange);return life;}
 function refresh(time){
  const active=graphicsSettings.enabled('lights');if(!active){state.surfaceLightField=null;state.localLampDirections=[];field.clear();enabledBefore=false;return;}
  if(enabledBefore&&time-last<115&&revision===(state.worldEditRevision??0)){state.surfaceLightField=field.current;return;}enabledBefore=true;last=time;revision=state.worldEditRevision??0;
  const position=state.actor.position,candidates=[],groundLights=[],lampRequests=new Map(),surface=volumeExteriorFade(state.cutaway);
  if(!frameAnchor||vlength(vsub(position,frameAnchor))>120){frame=surfaceLightFrame(position,w.radius,3800);frameAnchor=[...position];}
  const add=(p,s,ground,intensity,id,crystal=false)=>{
   const point=emitterWorld(w,p,s,ground),d=vlength(vsub(point,position)),range=state.natureRange?.fadeEnd??2100;
   if(d>range+180)return;
   const life=crystal?crystalIntensity(p,d):volumeDistanceFade(d,range-300,range+80),descriptor={id,p,s,point,intensity,d,crystal};
   if(s.layer==='source')candidates.push(descriptor);
   if((s.layer==='ground'||crystal||s.id==='beacon'||s.id==='bulb')&&d<1600){
    const color=rgb(s.color).map(n=>n*(crystal?.55:.39)),radius=s.layer==='ground'?s.width*.43:crystal?Math.max(33,Math.min(78,p.w*.9)):s.id==='bulb'?68:47;
    const blink=p.kind==='relay'&&s.id.startsWith('beacon')?relayBeaconIntensity(p):1;
    const lampId=p.kind==='lamp'?objectKey(p):null;groundLights.push({position:point,strength:intensity*(crystal?1.12:.85)*life*volumeDistanceFade(d,1130,1560)*blink,color,radius,lampId});
    if(lampId&&d<1100){const old=lampRequests.get(lampId);if(!old||radius>old.radius){const bulb=equipmentLightSpecs('lamp').find(q=>q.id==='bulb');lampRequests.set(lampId,{id:lampId,unit:p,source:emitterWorld(w,p,bulb,ground),radius,d});}}
   }
  };
  if(surface>.005){
   for(const p of scene.units){if(!p.view?.scene||!p.powered||p.enabled===false)continue;const specs=equipmentLightSpecs(p.kind);if(!specs.length)continue;const ground=anchor(p);if(!ground||vlength(vsub(ground,position))>2400)continue;const status=equipmentLightState(p);
    for(const s of specs){
     if(p.kind==='relay'&&s.id==='mast'&&p.view.gpuMesh)continue;
     const intensity=lightIntensity(s,status,time,p.x*.016+p.y*.011);if(intensity>.001)add(p,s,ground,intensity,objectKey(p)+':'+s.id);
    }
   }
   const seen=new Set(),props=[...state.natureViews,...[...state.natureRetiring.values()].map(q=>q.prop)];
   for(const p of props){const lantern=p.kind==='tree'&&p.view?.texture?.key?.includes('tree-contact-v2-lantern');if(p.kind!=='crystal'&&!lantern||!p.view?.scene||p.hp===0||seen.has(p))continue;seen.add(p);const ground=p.volumeRetireAnchor??p.volumeLastPoint??p.volumeApprox??anchor(p);if(!ground||vlength(vsub(ground,position))>2400)continue;
    const art=templates.get(p.view.texture.key),color=art?.color??crystalColor(p),s={id:lantern?'lantern-fruit':'crystal',color,width:p.w,height:p.w,x:0,y:0,z:lantern?25:13,layer:'source'};add(p,s,ground,lantern?.17:.38,objectKey(p)+':'+s.id,true);
   }
  }
  emitters=candidates;const sortedLamps=[...lampRequests.values()].sort((a,b)=>a.d-b.d);state.localLampDirections=sortedLamps.slice(0,8);const localNature=sortedLamps.length?[...state.natural.values()].filter(p=>p.hp!==0&&['tree','crystal','rock'].includes(p.kind)&&p.volumeApprox&&vlength(vsub(p.volumeApprox,position))<1250):[];const masks=lampShadows.update(sortedLamps,scene.units.concat(localNature),anchor,state.worldEditRevision??0);const lampFade=new Map(sortedLamps.map(a=>[a.id,volumeDistanceFade(a.d,820,1100)]));for(const l of groundLights)if(l.lampId){l.occlusion=masks.get(l.lampId)??null;l.occlusionWeight=lampFade.get(l.lampId)??0;}
  // The field's true world coordinates are sampled by the terrain shader.
  // It includes every relevant light; the cave shader retains its own budget.
  const started=performance.now();state.surfaceLightField=field.request(frame,groundLights);fieldMs=performance.now()-started;
 }
 state.collectVolumeLights=(time,cave=[])=>{
  refresh(time);if(!graphicsSettings.enabled('lights'))return [];return cave.slice(0,8);
 };
 state.drawVolumeLights=(time)=>{
  if(!graphicsSettings.enabled('lights')){for(const r of pool.values()){r.source.setVisible(false);r.scatter?.setVisible(false);}state.lightMetrics={emitters:0,scattering:0,terrain:0,crystals:0,templates:templates.size};return;}
  refresh(time);const active=new Set(),camera=state.camera;let newBudget=2,crystals=0,flora=0,sourceCount=0;maskMs=0;
  for(const a of emitters){
   const {p,s,id,point:cachedPoint,crystal}=a,v=p.view;if(!v?.scene||!v.visible||p.hp===0)continue;
   const point=!crystal&&v.gpuMesh&&p.volumeLastPoint?emitterWorld(w,p,s,p.volumeLastPoint):cachedPoint;
   const fog=volumeFogAt(state,point),facing=volumeEmitterFacing(p,s,camera),off=p.kind==='relay'&&s.id.startsWith('beacon')?relayBeaconIntensity(p):1;
   // Extinction is continuous and shares the body's independent streaming
   // fade; there is no short-radius distance cutoff for an emissive pixel.
   const alpha=(crystal?(p.kind==='tree'?.39:.78):a.intensity)*facing*off*v.alpha*Math.pow(1-fog,1.55);
   if(alpha<.004)continue;const q=projectPlanetPoint(camera,point);if(!q)continue;
   active.add(id);let r=pool.get(id);
   if(crystal){
    let art=templates.get(v.texture.key);if(!templates.has(v.texture.key)&&newBudget>0&&maskMs<4){newBudget--;art=template(v);}if(!art)continue;
    if(!r||r.art!==art){r?.source.destroy();r?.scatter?.destroy();const source=scene.add.image(v.x,v.y,art.key).setBlendMode(1).setName('volume-emitter-glow');applyVolumeImageFog(source,0);source.volumeEmitterId=id;source.volumeEmissionCentroid=art.centroid;r={source,art,born:time};pool.set(id,r);}
    const fade=Math.min(1,Math.max(0,(time-r.born)/180));
    // The mask is padded around the *same* authored pixels and origin, so
    // turns, zoom, asymmetric crystal clusters and even landmarks align.
    r.source.setVisible(true).setPosition(v.x,v.y).setOrigin((v.displayOriginX+art.pad)/art.width,(v.displayOriginY+art.pad)/art.height).setScale(v.scaleX,v.scaleY).setRotation(v.rotation??0).setDepth(v.depth+.22).setAlpha(alpha*fade);if(v.volumeSurfaceDepthInput)bindVolumeSurfaceDepthSprite(r.source,state,v.volumeSurfaceDepthInput.point,v.volumeSurfaceDepthInput.normal,v.volumeSurfaceDepthInput.projection);if(p.kind==='tree')flora++;else crystals++;sourceCount++;continue;
   }
   if(!r){const source=lightPool(scene,0,0,s.width,s.height,s.color,0,0,'source').setName('volume-emitter-glow'),scatter=lightPool(scene,0,0,s.width,s.height,s.color,0,0,'field').setName('volume-fog-scatter');applyVolumeImageFog(source,0);applyVolumeImageFog(scatter,0);source.volumeEmitterId=id;scatter.volumeEmitterId=id;r={source,scatter,born:time};pool.set(id,r);}
   const offset=emitterOffset(p,s),yaw=(p.viewYaw??cameraSettings.yaw)*Math.PI/180,pitch=(p.volumeArtPitch??v.gpuMesh?.pitch??cameraSettings.pitch)*Math.PI/180,roll=v.rotation??0,factor=p.volumeScale?v.scaleX/p.volumeScale.x:q.scale;
   const lx=offset.x*Math.cos(yaw)-offset.y*Math.sin(yaw),ly=(offset.x*Math.sin(yaw)+offset.y*Math.cos(yaw))*Math.sin(pitch)-(s.z??0)*Math.cos(pitch)/Math.SQRT1_2;
   const physical=resolveVolumeDirectProjection(v.volumeRigidPose)??v.gpuMesh?.physical,xy=physical?projectVolumeModelVertex(physical,volumeEmitterVertex(p,s)):null;
   const sx=v.x+(xy?xy[0]:(lx*Math.cos(roll)-ly*Math.sin(roll)))*factor,sy=v.y+(xy?xy[1]:(lx*Math.sin(roll)+ly*Math.cos(roll)))*factor,fade=Math.min(1,Math.max(0,(time-r.born)/130));
   r.source.setVisible(true).setPosition(sx,sy).setDisplaySize(s.width*factor,s.height*factor).setDepth(v.depth+.22).setAlpha(alpha*fade);
   if(v.gpuMesh){bindVolumeSurfaceDepthSprite(r.source,state,point,vnorm(point),q);}
   sourceCount++;
   const mist=state.mistAt?.(point)??0,scattering=clamp((mist+fog*.18)*alpha*.8,0,.12);
   r.scatter.setVisible(scattering>.003).setPosition(sx,sy).setDisplaySize(s.width*factor*1.6,s.height*factor*1.4).setDepth(volumeRenderDepth(camera,q,.3)).setAlpha(scattering*fade);
   if(v.gpuMesh)bindVolumeSurfaceDepthSprite(r.scatter,state,point,vnorm(point),q);
  }
  for(const [id,r] of pool)if(!active.has(id)){r.source.destroy();r.scatter?.destroy();pool.delete(id);}
  state.lightMetrics={emitters:sourceCount,scattering:[...pool.values()].filter(r=>r.scatter?.visible).length,terrain:state.surfaceLightField?.count??0,crystals,flora,templates:templates.size,fieldMs,fieldWorker:field.metrics,maskMs,lampShadows:lampShadows.metrics};
 };
 scene.events.once('shutdown',()=>{lampShadows.destroy();field.destroy();for(const r of pool.values()){r.source.destroy();r.scatter?.destroy();}state.surfaceLightField=null;});
}
