import {spriteCoverage} from './occlusion-mask.js';
import {nearCamera} from './render-culling.js';
import {updateBuildingMeshView,meshCoversActor} from './building-mesh-renderer.js';
import {isSurfaceBillboard} from './surface-billboard.js';
import {projectShot} from '../shared/simulation/shot.js';
import {Orbit,cameraSettings,withYaw,basis,reproject} from './projection.js';
import {projectSurface,surfaceLine,worldWidth,worldHeight} from '../shared/simulation/terrain.js';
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
function refreshSurfaceGrid(scene){
  const grid=scene.grid;if(!grid?.visible)return;
  // The frontier has more than twice as many cells. There is no reason to
  // rasterize its invisible build lattice after every camera turn.
  grid.clear().lineStyle(1,0xc997ae,.15);
  for(let x=0;x<=worldWidth;x+=32)grid.strokePoints(surfaceLine(x,0,x,worldHeight),false);
  for(let y=0;y<=worldHeight;y+=32)grid.strokePoints(surfaceLine(0,y,worldWidth,y),false);
  grid.surfaceYawDirty=false;
}
export function updateOrbit(scene,delta){
  const old=scene.viewAngle??cameraSettings.yaw;
  orbit.advance(delta);
  cameraSettings.yaw=orbit.yaw;
  scene.viewAngle=orbit.yaw;
  if(old===orbit.yaw){
    if(scene.surfaceRelief&&scene.grid?.visible&&scene.grid.surfaceYawDirty)refreshSurfaceGrid(scene);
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
export function coversPlayer(prop,actor){
  const v=prop.view;
  if(!v.texture||actor.y>=prop.front||actor.y+5<prop.top||Math.abs(actor.x-v.x)>prop.halfWidth+15)return false;
  if(v.gpuMesh)return meshCoversActor(v,actor);
  const source=v.texture.getSourceImage();
  if(!source.getContext)return false;
  const mask=spriteCoverage(source);if(!mask)return false;
  for(const [l,t,r,b] of actor.occlusionSpans??[[-8,-31,8,0]]){
    for(let y=t;y<b;y+=1.5)for(let x=l;x<r;x+=1.5){
      const u=Math.floor((actor.x+x-v.x)/v.scaleX+v.displayOriginX);
      const w=Math.floor((actor.y+y-v.y)/v.scaleY+v.displayOriginY);
      if(u>=0&&u<source.width&&w>=0&&w<source.height&&mask[w*source.width+u])return true;
    }
  }
  return false;
}
