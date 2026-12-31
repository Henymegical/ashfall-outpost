import {attachVolumeCombatVisual} from './volume-combat-visual.js';
import {attachVolumeSession,volumeSessionRequested} from './volume-session.js';
import {createPlanetVolume,serializePlanetVolume,volumeDepth,volumeTemperature,excavateVolume,naturalMouth,volumeGeology,vlength,vsub,vnorm,vscale,vadd,vdot,sampleVolumeDensity} from '../shared/simulation/planet-volume.js';
import {createVolumePlayer,stepVolumePlayer,serializeVolumePlayer} from '../shared/simulation/planet-volume-player.js';
import {makePlanetCamera,projectPlanetPoint,planetScreenRay,constrainPlanetCamera} from '../shared/simulation/planet-camera.js';
import {radialToVolumeGrid,canonicalVolumeCell,volumeUnitCenter,volumeFootprintLevel,validVolumeFootprint,volumeFootprintsOverlap,volumeDistanceToFootprint,createVolumeCollisionIndex,volumeFootprintCells} from '../shared/simulation/volume-grid.js';
import {volumeSurfaceProps,createVolumeStarterDeposits} from '../shared/simulation/volume-surface.js';
import {volumeChunkKey} from '../shared/simulation/planet-volume.js';
import {propId} from './world.js';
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
 const state={world,actor,renderer,canvas,camera:null,yaw:-Math.PI/6,targetYaw:-Math.PI/6,distance:580,cutaway:0,cutSlope:[0,0,0],lastUI:-Infinity,lastStep:0,mining:null,aim:null,anchors:new Map(),lastDepth:0};
 scene.volumePlanet=state;const coopLink=document.querySelector('.coop-entry');if(coopLink){coopLink.href='?world=volume&coop=online&seed='+scene.seed;coopLink.textContent='Кооп';}scene.journey={view:null,trackSurface:o=>o,save:()=>null};
 state.natural=new Map();state.naturalOverrides=new Map();state.natureRegion='';state.natureAnchor=null;state.pendingNature=[];
 state.rebuildCollision=()=>{world.collideActor=createVolumeCollisionIndex(world,scene.props);};state.rebuildCollision();
 state.syncNature=(raw=null)=>{
  let changed=false;
  if(raw)for(const [id,p] of Object.entries(raw)){if(state.naturalOverrides.get(id)!==p.hp){state.naturalOverrides.set(id,p.hp);changed=true;}}
  const depth=volumeDepth(world,actor.position),key=depth<60?'surface':'underground';
  if(!changed&&key===state.natureRegion&&(!state.natureAnchor||vlength(vsub(actor.position,state.natureAnchor))<180))return;state.natureRegion=key;state.natureAnchor=[...actor.position];
  const props=depth<60?[...createVolumeStarterDeposits(world),...volumeSurfaceProps(world,actor.position,state.naturalOverrides)]:[],next=new Map();
  for(const p of props){const id=propId(p);if(next.has(id))continue;let q=state.natural.get(id);
   if(q){Object.assign(q,p);state.natural.delete(id);}else{q=p;scene.props.push(q);}next.set(id,q);
  }
  for(const p of state.natural.values()){p.view?.destroy();p.marker?.destroy();p.portMarker?.destroy();p.crystalLight?.destroy();const i=scene.props.indexOf(p);if(i>=0)scene.props.splice(i,1);}
  state.natural=next;state.pendingNature=[...next.values()].filter(p=>!p.view?.scene).sort((a,b)=>vlength(vsub(volumeUnitCenter(world,a),actor.position))-vlength(vsub(volumeUnitCenter(world,b),actor.position)));scene.oreCells=[...next.values()].filter(p=>p.kind==='deposit');state.rebuildCollision();
 };
 state.streamNature=()=>{const started=performance.now();for(let i=0;i<18&&state.pendingNature.length;i++){const p=state.pendingNature.shift();if(state.natural.get(propId(p))===p&&!p.view?.scene)scene.drawProp(p);if(i>=4&&performance.now()-started>4)break;}};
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
  const pitch=Math.PI/4+state.cutaway*.10,dist=state.distance*(1-state.cutaway*.10);
  state.camera=makePlanetCamera(state.renderPosition??actor.position,actor.frame,{yaw:state.yaw,distance:dist,pitch,perspective:.16,width:canvas.width,height:canvas.height});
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
  if(!point){point=volumeUnitCenter(world,p,{accurate:true});state.anchors.set(k,point);if(state.anchors.size>3000)state.anchors.delete(state.anchors.keys().next().value);}
  return point;
 }
 function positionProp(p){
  const v=p.view;if(!v?.scene)return;const depth=volumeDepth(world,actor.position),approx=volumeUnitCenter(world,p);
  if(!approx||depth>=45||vlength(vsub(approx,actor.position))>1600||vdot(vnorm(approx),vsub(state.camera.eye,approx))< -20){v.setVisible(false);p.crystalLight?.setVisible(false);return;}
  const point=anchor(p),proj=projectPlanetPoint(state.camera,point);
  const visible=depth<45&&p.volumeGrid&&p.kind!=='cave'&&p.hp!==0&&Boolean(proj)&&vlength(vsub(point,actor.position))<1800;
  v.setVisible(visible);p.marker?.setVisible(false);p.portMarker?.setVisible(false);p.crystalLight?.setVisible(false);if(!visible)return;
  p.volumeScale??={x:v.scaleX,y:v.scaleY};const factor=Math.max(.12,Math.min(2.4,proj.scale));
  v.setPosition(proj.x,proj.y).setScale(p.volumeScale.x*factor,p.volumeScale.y*factor).setDepth(10000+state.camera.far-proj.z);
  p.front=proj.y+v.displayHeight*.2;p.top=proj.y-v.displayHeight*.75;p.halfWidth=v.displayWidth*.5;
 }
 scene.getCell=pointer=>{
  if(!state.camera||volumeDepth(world,actor.position)>40)return null;const ray=planetScreenRay(state.camera,pointer.x,pointer.y),hit=raycastVolume(world,ray.origin,ray.direction,1800);
  if(!hit)return null;return canonicalVolumeCell(hit.point);
 };
 scene.targetUnit=()=>{
  const pointer=scene.input.activePointer,cell=scene.getCell(pointer),under=scene.units.filter(p=>p.view?.visible&&pointer.x>p.view.x-p.view.displayWidth*.53&&pointer.x<p.view.x+p.view.displayWidth*.53&&pointer.y>p.top&&pointer.y<p.front);
  return under.sort((a,b)=>b.view.depth-a.view.depth)[0]??(cell&&scene.units.find(p=>volumeFootprintCells(p).some(c=>c.x===cell.x&&c.y===cell.y)));
 };
 scene.near=(p,range=78)=>{if(!p)return false;return volumeDistanceToFootprint(actor.position,p,world.radius)<=range;};
 scene.placementError=cell=>{
  if(!cell)return 'Выбери участок на поверхности';
  if(volumeDepth(world,actor.position)>24)return 'Наземная постройка требует поверхности';
  const p=scene.ghost;if(!p)return 'Выбери постройку';const {x,y}=cell,{w,h,kind}=p,placed={...p,x,y,volumeGrid:true};
  if(['freight','caveprobe','dock'].includes(kind))return 'Эта система ещё переносится в объёмный мир';
  if(vlength(vsub(volumeUnitCenter(world,placed),actor.position))>160)return 'Слишком далеко';
  if(!volumeFootprintLevel(world,placed,7))return 'Нужна ровная площадка';

  if(scene.props.some(q=>q.kind!=='deposit'&&q.kind!=='cave'&&q.hp!==0&&volumeFootprintsOverlap(placed,q)))return 'Место занято';
  if(kind!=='belt'&&volumeDistanceToFootprint(actor.position,placed,world.radius)<9)return 'Отойди от клетки';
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
 scene.mine=()=>{if(scene.inBag||scene.building||state.mining)return;
  const pointer=scene.input.activePointer,target=[...state.natural.values()].filter(p=>p.kind!=='deposit'&&p.view?.visible&&pointer.x>p.view.x-p.halfWidth&&pointer.x<p.view.x+p.halfWidth&&pointer.y>p.top&&pointer.y<p.front&&scene.near(p,65)).sort((a,b)=>b.front-a.front)[0];
  if(target&&state.dispatch){state.dispatch('volume-mine',{targetId:propId(target),direction:vnorm(vsub(anchor(target),actor.position))});return;}
  const hit=miningTarget();if(!hit){scene.message('Наведи на породу в пределах досягаемости');return;}if(state.dispatch){state.dispatch('volume-mine',{direction:vnorm(vsub(hit.point,vadd(actor.position,vscale(actor.frame.up,16))))});return;}state.mining={hit,elapsed:0};};
 scene.firePlayer=pointer=>{
  if(!scene.equipped){scene.message('H — экипировать карабин');return;}
  if(!state.dispatch||!state.camera)return;
  const origin=vadd(actor.position,vscale(actor.frame.up,14)),enemy=state.aimEnemy?.(pointer);let direction;
  if(enemy)direction=vnorm(vsub(vadd(enemy.position,vscale(vnorm(enemy.position),12)),origin));
  else{const ray=planetScreenRay(state.camera,pointer.x,pointer.y),den=vdot(ray.direction,actor.frame.up);
   if(Math.abs(den)>.001){const t=vdot(vsub(origin,ray.origin),actor.frame.up)/den;if(t>0){const target=vadd(ray.origin,vscale(ray.direction,t));direction=vnorm(vsub(target,origin));}}
  }
  state.dispatch('volume-fire',{direction:direction??actor.frame.forward});state.shotAt=scene.time.now;
 };
 scene.drawCellPreview=()=>{
  scene.cellPreview.clear();const hit=state.aim;
  if(scene.building&&scene.ghost){const cell=scene.getCell(scene.input.activePointer);if(cell){const p=scene.ghost,q=projectPlanetPoint(state.camera,volumeUnitCenter(world,{...p,x:cell.x,y:cell.y,volumeGrid:true}));if(q){p.view.setVisible(true).setPosition(q.x,q.y).setDepth(19000);p.view.setAlpha(scene.placementError(cell)?.4:.85);}}else scene.ghost.view.setVisible(false);}
  else if(hit){const q=projectPlanetPoint(state.camera,hit.point);if(q)scene.cellPreview.lineStyle(2,0xd7d1aa,.86).strokeCircle(q.x,q.y,7);}
 };
 state.update=(time,delta)=>{
  const dt=Math.min(delta,50),keys=scene.keys,x=scene.inBag?0:Number(keys.D.isDown||keys.RIGHT.isDown)-Number(keys.A.isDown||keys.LEFT.isDown),y=scene.inBag?0:Number(keys.W.isDown||keys.UP.isDown)-Number(keys.S.isDown||keys.DOWN.isDown),moving=Math.hypot(x,y)>0;
  // Canonical radial actor, not a 2D map boundary or teleport.
  const traveled=state.sessionStep?state.sessionStep(dt,x,y):stepVolumePlayer(world,actor,{x,y,yaw:state.yaw},dt);scene.walking=moving&&traveled>.1;scene.health=actor.health;
  const p=radialToVolumeGrid(actor.position);scene.position=p;state.syncNature();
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
  const surface=volumeDepth(world,actor.position)<30;
  // Same actual factory, power, recipes, buffers, research and inventory as
  // the existing scene. Far away, the original district keeps simulating.
  if(!state.sessionStep){scene.advanceBase(time,delta,!surface);actor.health=scene.health;}
  updateCamera(dt);renderer.update(actor.position);renderer.render(state.camera,actor.position);state.streamNature();
  for(const p of scene.props)positionProp(p);
  for(const e of scene.enemies??[]){const point=volumeUnitCenter(world,{x:e.x,y:e.y,w:0,h:0,volumeGrid:true}),q=projectPlanetPoint(state.camera,point);if(e.view?.scene)e.view.setVisible(surface&&Boolean(q)).setPosition(q?.x??0,q?.y??0).setDepth(10000+state.camera.far-(q?.z??0));}
  state.drawPeers?.(time);state.drawCombat?.(time,dt);const avatar=projectPlanetPoint(state.camera,state.renderPosition??actor.position);if(avatar){placeActor(scene.player,{x:avatar.x,y:avatar.y},scene.facing,false,{equipment:state.mining||state.serverMining?'drill':scene.equipped?'carbine':null,gear:scene.gear,moving:scene.walking,moveFacing:scene.facing,mining:state.mining?state.mining.elapsed/1100:(state.serverMining??0)/1100,time});scene.player.setScale(Math.min(1.7,avatar.scale)).setDepth(18500);}
  scene.effects?.setVisible(false);state.aim=miningTarget();scene.drawCellPreview();
  if(time-state.lastUI>200){state.lastUI=time;scene.updateStatus();if(state.mining)document.getElementById('hint').textContent='Выработка породы · '+Math.round(state.mining.elapsed/gearMiningTime(scene.gear,1100)*100)+'%';else if(scene.building)document.getElementById('hint').textContent=scene.placementError(scene.getCell(scene.input.activePointer))||'ЛКМ — поставить';else document.getElementById('hint').textContent=state.aim?'F — копать '+(MATERIALS[state.aim.material]?.short??'порода'):'WASD — ходьба · Space — прыжок · Q/E — камера · F — копать';}
 };
 state.serialize=()=>({volumeWorld:serializePlanetVolume(world),volumePlayer:serializeVolumePlayer(actor)});
 updateCamera();renderer.render(state.camera,actor.position);scene.updateStatus();
 attachVolumeCombatVisual(scene,state);if(volumeSessionRequested())attachVolumeSession(scene,state);
 return state;
}
