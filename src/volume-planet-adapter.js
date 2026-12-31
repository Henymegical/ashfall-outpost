import {attachVolumeSession,volumeSessionRequested} from './volume-session.js';
import {createPlanetVolume,serializePlanetVolume,volumeDepth,volumeTemperature,excavateVolume,naturalMouth,volumeGeology,vlength,vsub,vnorm,vscale,vadd,vdot,sampleVolumeDensity} from '../shared/simulation/planet-volume.js';
import {createVolumePlayer,stepVolumePlayer,serializeVolumePlayer} from '../shared/simulation/planet-volume-player.js';
import {makePlanetCamera,projectPlanetPoint,planetScreenRay,constrainPlanetCamera} from '../shared/simulation/planet-camera.js';
import {legacyVolumeGrid,volumeGridGround,inVolumeBaseGrid,volumeLevelFootprint,volumePropCollision,LEGACY_ORIGIN} from '../shared/simulation/volume-chart.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
import {createVolumeTerrainRenderer} from './planet-volume-renderer.js';
import {disableHeightLens} from './height-lens.js';
import {cameraSettings} from './projection.js';
import {createProp,placeActor,paintEquipment} from './primitives.js';
import {gameState,canStand,CELL} from './world.js';
import {gearMiningTime} from '../shared/simulation/expedition-gear.js';
import {MATERIALS} from '../shared/simulation/materials.js';
import {outputs,slots,items,drillOre} from './factory.js';
import {BUILD_RANGE} from '../shared/simulation/actions.js';

export function volumeWorldRequested(search=globalThis.location?.search??''){
 const p=new URLSearchParams(search);return p.get('world')==='volume';
}
// This adapter is part of the existing Planet scene. The old inventory,
// recipes, factory state and authored sprite assets are still the same;
// only the physical world and projection are replaced in this migration mode.
export function attachVolumePlanet(scene,saved){
 const world=createPlanetVolume(scene.seed,saved?.volumeWorld??{}),actor=createVolumePlayer(world,saved?.volumePlayer??{}),parent=scene.game.canvas.parentElement;
 const canvas=document.createElement('canvas');canvas.id='ashfall-volume-terrain';canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;image-rendering:pixelated;pointer-events:none;z-index:0';
 document.body.classList.add('volume-world');parent.style.position='relative';parent.insertBefore(canvas,scene.game.canvas);scene.game.canvas.style.position='relative';scene.game.canvas.style.zIndex='1';
 const renderer=createVolumeTerrainRenderer(canvas,world),camera=scene.cameras.main;
 scene.surfaceGroundStream?.dispose?.();scene.farPropStream?.dispose?.();disableHeightLens(camera);scene.heightLens=null;
 camera.stopFollow();camera.removeBounds();camera.setZoom(1);camera.setScroll(0,0);camera.setBackgroundColor('rgba(0,0,0,0)');
 scene.grid?.setVisible(false);scene.caveLabel?.setVisible(false);
 const state={world,actor,renderer,canvas,camera:null,yaw:0,targetYaw:0,distance:580,cutaway:0,cutSlope:[0,0,0],lastUI:-Infinity,lastStep:0,mining:null,aim:null,anchors:new Map(),lastDepth:0};
 scene.volumePlanet=state;const coopLink=document.querySelector('.coop-entry');if(coopLink){coopLink.href='?world=volume&coop=online&seed='+scene.seed;coopLink.textContent='Кооп';}scene.journey={view:null,trackSurface:o=>o,save:()=>null};
 // The existing grid district is preserved. Objects outside the initial
 // migrated district are not copied as ghost props into other hemispheres.
 for(const p of scene.props){if(!inVolumeBaseGrid(p)||p.kind==='cave'){p.view?.setVisible(false);p.crystalLight?.setVisible(false);}}
 world.collideActor=position=>volumePropCollision(world,position,scene.props);
 function size(){const w=scene.scale.width,h=scene.scale.height;if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}}
 const resize=()=>size();scene.scale.on('resize',resize);
 scene.events.once('shutdown',()=>{scene.scale.off('resize',resize);renderer.destroy();canvas.remove();document.body.classList.remove('volume-world');});
 size();renderer.update(actor.position);
 const oldStatus=scene.updateStatus.bind(scene),oldSelect=scene.select.bind(scene);
 const updateCamera=(dt=16)=>{
  size();state.yaw+=(state.targetYaw-state.yaw)*Math.min(1,dt/140);
  const depth=volumeDepth(world,actor.position),cut=Math.max(0,Math.min(1,(depth-12)/65));
  // Continuous camera framing; opening the visible roof never alters the
  // actual solid density or the player's collision and mining authority.
  state.cutaway+=(cut-state.cutaway)*(1-Math.exp(-dt/180));
  const pitch=.43+state.cutaway*.31,dist=state.distance*(1-state.cutaway*.19);
  state.camera=makePlanetCamera(state.renderPosition??actor.position,actor.frame,{yaw:state.yaw,distance:dist,pitch,width:canvas.width,height:canvas.height});
  state.camera.cutaway=state.cutaway;
  if(state.cutaway>.06){
   const feet=actor.position,epsilon=5,normal=vnorm([0,1,2].map(i=>{const a=[...feet],b=[...feet];a[i]-=epsilon;b[i]+=epsilon;return sampleVolumeDensity(world,a)-sampleVolumeDensity(world,b);}));
   const dn=vdot(normal,actor.frame.up),tangent=vsub(normal,vscale(actor.frame.up,dn));
   const slope=dn>.45?vscale(tangent,-Math.min(1/dn,.58/Math.max(.001,vlength(tangent)))):[0,0,0];
   state.cutSlope=vadd(state.cutSlope,vscale(vsub(slope,state.cutSlope),1-Math.exp(-dt/240)));
  }else state.cutSlope=[0,0,0];
  state.camera.cutSlope=state.cutSlope;
  return state.camera;
 };
 const orbit=(key,sign)=>scene.input.keyboard.on('keydown-'+key,event=>{if(!event.repeat&&!scene.inBag)state.targetYaw+=sign*Math.PI/2;});
 orbit('Q',-1);orbit('E',1);
 scene.input.on('wheel',(_pointer,_objects,_dx,dy)=>{if(!scene.inBag)state.distance=Math.max(300,Math.min(1150,state.distance+Math.sign(dy)*65));});
 function anchor(p){
  const k=p.kind+':'+p.x+':'+p.y+':'+p.w+':'+p.h;let point=state.anchors.get(k);
  if(!point){point=volumeGridGround(world,p.x+p.w/2,p.y+p.h/2,{accurate:true});state.anchors.set(k,point);}
  return point;
 }
 function positionProp(p){
  const v=p.view;if(!v?.scene)return;const depth=volumeDepth(world,actor.position),point=anchor(p),proj=projectPlanetPoint(state.camera,point);
  const visible=depth<45&&inVolumeBaseGrid(p)&&p.kind!=='cave'&&p.hp!==0&&Boolean(proj)&&vlength(vsub(point,actor.position))<1800;
  v.setVisible(visible);p.marker?.setVisible(false);p.portMarker?.setVisible(false);p.crystalLight?.setVisible(false);if(!visible)return;
  p.volumeScale??={x:v.scaleX,y:v.scaleY};const factor=Math.max(.12,Math.min(2.4,proj.scale));
  v.setPosition(proj.x,proj.y).setScale(p.volumeScale.x*factor,p.volumeScale.y*factor).setDepth(10000+state.camera.far-proj.z);
  p.front=proj.y+v.displayHeight*.2;p.top=proj.y-v.displayHeight*.75;p.halfWidth=v.displayWidth*.5;
 }
 scene.getCell=pointer=>{
  if(!state.camera||volumeDepth(world,actor.position)>40)return null;const ray=planetScreenRay(state.camera,pointer.x,pointer.y),hit=raycastVolume(world,ray.origin,ray.direction,1800);
  if(!hit)return null;const p=legacyVolumeGrid(hit.point);if(!inVolumeBaseGrid(p))return null;return {x:Math.floor(p.x/CELL)*CELL,y:Math.floor(p.y/CELL)*CELL};
 };
 scene.targetUnit=()=>{
  const pointer=scene.input.activePointer,cell=scene.getCell(pointer),under=scene.units.filter(p=>p.view?.visible&&pointer.x>p.view.x-p.view.displayWidth*.53&&pointer.x<p.view.x+p.view.displayWidth*.53&&pointer.y>p.top&&pointer.y<p.front);
  return under.sort((a,b)=>b.view.depth-a.view.depth)[0]??(cell&&scene.units.find(p=>cell.x>=p.x&&cell.x<p.x+p.w&&cell.y>=p.y&&cell.y<p.y+p.h));
 };
 scene.near=(p,range=78)=>{if(!p)return false;return vlength(vsub(anchor(p),actor.position))<=range+Math.max(p.w??0,p.h??0)*.35;};
 scene.placementError=cell=>{
  if(!cell||!inVolumeBaseGrid(cell))return 'Строй на площадке начального форпоста';
  if(volumeDepth(world,actor.position)>24)return 'Наземная постройка требует поверхности';
  const p=scene.ghost;if(!p)return 'Выбери постройку';const {x,y}=cell,{w,h,kind}=p;
  if(['freight','caveprobe','dock'].includes(kind))return 'Эта система ещё переносится в объёмный мир';
  if(vlength(vsub(volumeGridGround(world,x+w/2,y+h/2),actor.position))>160)return 'Слишком далеко';
  if(!volumeLevelFootprint(world,x,y,w,h,7))return 'Нужна ровная площадка';
  if(kind==='drill'&&!drillOre({x,y,w,h},scene.oreCells))return 'Бур над доступным месторождением';
  if(scene.props.some(q=>q.kind!=='deposit'&&q.kind!=='cave'&&q.hp!==0&&x<q.x+q.w&&x+w>q.x&&y<q.y+q.h&&y+h>q.y))return 'Место занято';
  return '';
 };
 scene.drawProp=p=>{if(p.kind==='cave')return;createProp(scene,p,true);positionProp(p);};
 scene.updateStatus=()=>{oldStatus();const depth=Math.round(volumeDepth(world,actor.position)),heat=Math.round(volumeTemperature(world,actor.position));document.getElementById('game-status').textContent=(depth>12?'Недра · глубина '+depth:'Сферическая поверхность · высота '+Math.round(-depth))+' · '+heat+'°C · R '+world.radius;};
 scene.select=(kind,force=false)=>{oldSelect(kind,force);scene.grid.setVisible(false);};
 function miningTarget(){
  if(!state.camera)return null;const pointer=scene.input.activePointer;let hit;
  if(scene.pointerInGame){
   const ray=planetScreenRay(state.camera,pointer.x,pointer.y);
   if(state.cutaway>.25){
    // Project the pointer onto the actor's tangent plane, then trace from
    // the real drill/head. This prevents a visual cutaway mining through walls.
    const origin=vadd(actor.position,vscale(actor.frame.up,16)),denom=vdot(ray.direction,actor.frame.up);
    if(Math.abs(denom)>.001){const t=vdot(vsub(origin,ray.origin),actor.frame.up)/denom;
     if(t>0){const target=vadd(ray.origin,vscale(ray.direction,t)),direction=vsub(target,origin);if(vlength(direction)>3)hit=raycastVolume(world,origin,vnorm(vadd(direction,vscale(actor.frame.up,-12))),68);}
    }
   }else hit=raycastVolume(world,ray.origin,ray.direction,1800);
  }
  if(hit&&vlength(vsub(hit.point,actor.position))<75)return hit;
  const origin=vadd(actor.position,vscale(actor.frame.up,16)),direction=vnorm(vadd(actor.frame.forward,vscale(actor.frame.up,-.35)));
  hit=raycastVolume(world,origin,direction,68);return hit&&vlength(vsub(hit.point,actor.position))<75?hit:null;
 }
 scene.mine=()=>{if(scene.inBag||scene.building||state.mining)return;const hit=miningTarget();if(!hit){scene.message('Наведи на породу в пределах досягаемости');return;}if(state.dispatch){state.dispatch('volume-mine',{direction:vnorm(vsub(hit.point,vadd(actor.position,vscale(actor.frame.up,16))))});return;}state.mining={hit,elapsed:0};};
 scene.firePlayer=()=>{scene.message('Боевая геометрия ещё переносится в объёмный мир');};
 scene.drawCellPreview=()=>{
  scene.cellPreview.clear();const hit=state.aim;
  if(scene.building&&scene.ghost){const cell=scene.getCell(scene.input.activePointer);if(cell){const p=scene.ghost,q=projectPlanetPoint(state.camera,volumeGridGround(world,cell.x+p.w/2,cell.y+p.h/2));if(q){p.view.setVisible(true).setPosition(q.x,q.y).setDepth(19000);p.view.setAlpha(scene.placementError(cell)?.4:.85);}}else scene.ghost.view.setVisible(false);}
  else if(hit){const q=projectPlanetPoint(state.camera,hit.point);if(q)scene.cellPreview.lineStyle(2,0xd7d1aa,.86).strokeCircle(q.x,q.y,7);}
 };
 state.update=(time,delta)=>{
  const dt=Math.min(delta,50),keys=scene.keys,x=scene.inBag?0:Number(keys.D.isDown||keys.RIGHT.isDown)-Number(keys.A.isDown||keys.LEFT.isDown),y=scene.inBag?0:Number(keys.W.isDown||keys.UP.isDown)-Number(keys.S.isDown||keys.DOWN.isDown),moving=Math.hypot(x,y)>0;
  // Canonical radial actor, not a 2D map boundary or teleport.
  const traveled=state.sessionStep?state.sessionStep(dt,x,y):stepVolumePlayer(world,actor,{x,y,yaw:state.yaw},dt);scene.walking=moving&&traveled>.1;scene.health=actor.health;
  const p=legacyVolumeGrid(actor.position);scene.position=p??{x:50000,y:50000};
  if(moving){scene.facing={x,y:-y};state.mining=null;}
  else if(state.mining){
   state.mining.elapsed+=dt;
   if(state.mining.elapsed>=gearMiningTime(scene.gear,1100)){
    const h=state.mining.hit,center=vsub(h.point,vscale(h.normal,12)),r=excavateVolume(world,center,26,{player:actor.position});state.mining=null;
    if(!r.error){for(const [k,n] of Object.entries(r.reward))gameState[k]=(gameState[k]??0)+n;renderer.excavated(r.dirty);state.anchors.clear();scene.message(Object.entries(r.reward).map(([k,n])=>'+'+n+' '+MATERIALS[k].short).join(' · ')||'Порода снята');scene.saveProgress?.();}
    else scene.message(r.error==='core-heat'?'Горячая зона ядра — порода недоступна':r.error==='out-of-range'?'Подойди ближе':'Здесь уже пусто');
    if(keys.F.isDown)scene.mine();
   }
  }
  if(scene.openUnit&&!scene.near(scene.openUnit,110))scene.toggleBag(false);
  const surface=volumeDepth(world,actor.position)<30&&inVolumeBaseGrid(scene.position);
  // Same actual factory, power, recipes, buffers, research and inventory as
  // the existing scene. Far away, the original district keeps simulating.
  if(!state.sessionStep){scene.advanceBase(time,delta,!surface);actor.health=scene.health;}
  updateCamera(dt);renderer.update(actor.position);renderer.render(state.camera,actor.position);
  for(const p of scene.props)positionProp(p);
  for(const e of scene.enemies??[]){const point=volumeGridGround(world,e.x,e.y),q=projectPlanetPoint(state.camera,point);if(e.view?.scene)e.view.setVisible(surface&&Boolean(q)).setPosition(q?.x??0,q?.y??0).setDepth(10000+state.camera.far-(q?.z??0));}
  state.drawPeers?.(time);const avatar=projectPlanetPoint(state.camera,state.renderPosition??actor.position);if(avatar){placeActor(scene.player,{x:avatar.x,y:avatar.y},scene.facing,false,{equipment:state.mining||state.serverMining?'drill':scene.equipped?'carbine':null,gear:scene.gear,moving:scene.walking,moveFacing:scene.facing,mining:state.mining?state.mining.elapsed/1100:(state.serverMining??0)/1100,time});scene.player.setScale(Math.min(1.7,avatar.scale)).setDepth(18500);}
  scene.effects?.setVisible(false);state.aim=miningTarget();scene.drawCellPreview();
  if(time-state.lastUI>200){state.lastUI=time;scene.updateStatus();if(state.mining)document.getElementById('hint').textContent='Выработка породы · '+Math.round(state.mining.elapsed/gearMiningTime(scene.gear,1100)*100)+'%';else if(scene.building)document.getElementById('hint').textContent=scene.placementError(scene.getCell(scene.input.activePointer))||'ЛКМ — поставить';else document.getElementById('hint').textContent=state.aim?'F — копать '+(MATERIALS[state.aim.material]?.short??'порода'):'WASD — ходьба · Q/E — камера · F — копать';}
 };
 state.serialize=()=>({volumeWorld:serializePlanetVolume(world),volumePlayer:serializeVolumePlayer(actor)});
 updateCamera();renderer.render(state.camera,actor.position);scene.updateStatus();
 if(volumeSessionRequested())attachVolumeSession(scene,state);
 return state;
}
