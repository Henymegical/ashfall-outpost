import {sampledActorCoverage,surfaceOcclusionTarget,easeSurfaceOpacity} from './surface-occlusion.js';
import {refreshSurfaceGrid} from './surface-build-grid.js';
import {spriteCoverage} from './occlusion-mask.js';
import {nearCamera} from './render-culling.js';
import {updateBuildingMeshView,meshActorCoverage} from './building-mesh-renderer.js';
import {isSurfaceBillboard} from './surface-billboard.js';
import {projectShot} from '../shared/simulation/shot.js';
import {Orbit,cameraSettings,withYaw,basis,reproject} from './projection.js';
import {projectSurface} from '../shared/simulation/terrain.js';
import {propArtAngle,createProp,paintEquipment,updatePropHitArea,isEquipmentProp,warmEquipmentArt} from './primitives.js';
import {rotateWalls,ensureCaveWallVisibility} from './cave-visual.js';

const orbit=new Orbit();
export function bindOrbit(scene){
  for(const [key,sign] of [['Q',-1],['E',1]]){
    scene.input.keyboard.addKey(key).on('down',(_,event)=>{
      if(!event.repeat&&!scene.inBag&&scene.sys.isActive())orbit.turn(sign);
    });
  }
}
function refreshProp(scene,p,{s,c,tilt}){
  const center=projectSurface(p.x+p.w/2,p.y+p.h/2);
  if(p.kind==='cave'){
    p.redrawMouth?.();
    return;
  }
  const yaw=p.view.gpuMesh?cameraSettings.yaw:propArtAngle(p,true);
  if(p.view.gpuMesh){
    updateBuildingMeshView(p.view,yaw);p.viewYaw=yaw;updatePropHitArea(p);
  }else if(p.viewYaw!==yaw&&(scene.ghost===p||!isEquipmentProp(p.kind)||nearCamera(scene,center.x,center.y,220))){
    // Texture frames are cached. Swap the texture on the existing Image
    // instead of destroying it (and its light, input and display-list record).
    withYaw(yaw,()=>createProp(scene,p,false,p.view));
  }
  p.front=center.y+(s*p.w+c*p.h)*tilt*.5;
  if(!isSurfaceBillboard(p.kind))p.halfWidth=(c*p.w+s*p.h)*.5;
  else p.halfWidth=p.artHalfWidth??p.halfWidth;
  p.top=center.y-p.artHeight;
  p.view.setPosition(center.x,center.y);
  p.crystalLight?.setPosition(center.x,center.y);
  if(scene.ghost===p)p.view.setDepth(19998);
  else if(p.kind!=='deposit'&&p.kind!=='belt')p.view.setDepth(10000+p.front);
  if(p.marker){
    p.marker.setPosition(center.x,center.y-(p.kind==='turret'?18:0)).setDepth(p.view.depth+.1);
    p.portMarker?.setPosition(center.x,center.y);
    paintEquipment(p);
  }
}
function refreshSurface(scene){
  const axes=basis();axes.c=Math.abs(axes.c);axes.s=Math.abs(axes.s);
  for(const p of scene.props)if(p.view?.scene)refreshProp(scene,p,axes);
  if(scene.ghost)refreshProp(scene,scene.ghost,axes);
  scene.heightLens?.rotate();
  if(scene.grid)scene.grid.surfaceYawDirty=true;
  if(scene.grid?.visible)refreshSurfaceGrid(scene);
}
export function updateOrbit(scene,delta){
  const old=scene.viewAngle??cameraSettings.yaw;
  orbit.advance(delta);
  cameraSettings.yaw=orbit.yaw;
  scene.viewAngle=orbit.yaw;
  if(old===orbit.yaw){
    if(scene.surfaceRelief&&scene.grid?.visible)refreshSurfaceGrid(scene);
    if(scene.surfaceRelief&&!scene.inBag&&!scene.walking&&!scene.motion?.moving&&delta>0&&delta<21)warmEquipmentArt(scene);
    if(!scene.surfaceRelief&&scene.wallPages){ensureCaveWallVisibility(scene);if(scene.wallPages.next().done)scene.wallPages=null;}
    return;
  }
  for(const key of ['facing','shotFacing']){
    if(!scene[key])continue;
    const d=reproject(scene[key],old);
    const len=Math.hypot(d.x,d.y)||1;
    scene[key]={x:d.x/len,y:d.y/len};
  }
  if(scene.localAim?.facing){
    const d=reproject(scene.localAim.facing,old),n=Math.hypot(d.x,d.y)||1;
    scene.localAim.facing={x:d.x/n,y:d.y/n};
  }
  const camera=scene.cameras.main;
  camera.removeBounds();
  const pos=scene.motion?.position??scene.position;
  if(scene.surfaceCamera){
    const anchor=scene.surfaceCamera.reset(pos);
    scene.cameraAnchor.setPosition(anchor.x,anchor.y);
    camera.centerOn(anchor.x,anchor.y);
  }
  for(const p of scene.children.list)if(p.orbitAnchor)p.orbitAnchor();
  if(scene.surfaceRelief)refreshSurface(scene);
  else if(scene.layout){
    rotateWalls(scene,orbit.yaw===orbit.target);
    scene.heightLens?.rotate();
    scene.lastMapKey='';
  }
  for(const round of scene.rounds??scene.localShots??[]){
    if(round.start){projectShot(round,scene.surfaceRelief?false:scene.layout);continue;}
    for(const key of ['origin','end'])if(round[key])round[key]=reproject(round[key],old);
  }
}

// Match occupied actor pixels against the prop atlas, including transparent
// gaps between branches. Reading a texture once keeps the hot path CPU-only.
export function surfacePropCoverage(prop,actor){
 const v=prop.view;
 if(!actor||!v?.texture||actor.y>=prop.front||actor.y+5<prop.top||Math.abs(actor.x-v.x)>prop.halfWidth+15)return 0;
 if(v.gpuMesh)return meshActorCoverage(v,actor);
 const source=v.texture.getSourceImage();if(!source.getContext)return 0;
 const mask=spriteCoverage(source);if(!mask)return 0;
 return sampledActorCoverage(actor.occlusionSpans,(x,y)=>{
  const u=Math.floor((actor.x+x-v.x)/v.scaleX+v.displayOriginX),w=Math.floor((actor.y+y-v.y)/v.scaleY+v.displayOriginY);
  return u>=0&&u<source.width&&w>=0&&w<source.height&&mask[w*source.width+u];
 });
}
export const coversPlayer=(prop,actor)=>surfacePropCoverage(prop,actor)>.10;
export function updateSurfacePropOpacity(prop,actor,delta,flashing=false){
 const target=flashing?.45:surfaceOcclusionTarget(surfacePropCoverage(prop,actor)),current=prop.view.alpha;
 const next=flashing?target:easeSurfaceOpacity(current,target,delta);
 if(next!==current)prop.view.setAlpha(next);
 return next;
}
