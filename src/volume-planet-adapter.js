import {attachVolumeShadows} from './volume-shadows.js';
import {attachVolumeTouchControls,volumeTouchAxes} from './volume-touch-controls.js';
import {VOLUME_PLAYER_SHOT_INTERVAL,VOLUME_PLAYER_AIM_HOLD} from '../shared/simulation/volume-combat.js';
import {volumeNatureRadius,volumeNatureOpacity} from './volume-nature-stream.js';
import {createVolumeCameraFollow,updateVolumeCameraFollow} from './volume-camera-follow.js';
import {attachVolumeLighting} from './volume-lighting.js';
import {attachVolumeAtmosphere} from './volume-atmosphere.js';
import {attachVolumeFinish} from './volume-finish.js';
import {graphicsSettings} from './graphics-settings.js';
import {fogPreference} from './fog-settings.js';
import {attachVolumeCaveDecor} from './volume-cave-decor.js';
import {updateBuildingMeshView,createBuildingMeshView,meshContainsScreenPoint} from './building-mesh-renderer.js';
import {updateSharedBeltCargo} from './shared-belt-renderer.js';
import {volumePropOpacity,volumeRenderDepth} from './volume-occlusion.js';
import {propArtAngle,warmEquipmentArt} from './primitives.js';
import {withYaw,Orbit} from './projection.js';
import {attachVolumeCombatVisual} from './volume-combat-visual.js';
import {attachVolumeSession,volumeSessionRequested} from './volume-session.js';
import {createPlanetVolume,serializePlanetVolume,volumeDepth,volumeTemperature,excavateVolume,naturalMouth,volumeGeology,vlength,vsub,vnorm,vscale,vadd,vdot,sampleVolumeDensity} from '../shared/simulation/planet-volume.js';
import {createVolumePlayer,stepVolumePlayer,serializeVolumePlayer,orientVolumePlayer} from '../shared/simulation/planet-volume-player.js';
import {makePlanetCamera,projectPlanetPoint,planetScreenRay,constrainPlanetCamera,projectPlanetFacing} from '../shared/simulation/planet-camera.js';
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
import {outputs,slots,items,drillOre,volumeBuildAvailable} from './factory.js';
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
 const state={world,actor,renderer,canvas,camera:null,cameraFollow:createVolumeCameraFollow(),orbit:new Orbit(-30),yaw:-Math.PI/6,targetYaw:-Math.PI/6,distance:580,visualZoom:1,cutaway:0,cutSlope:[0,0,0],lastUI:-Infinity,lastStep:0,mining:null,aim:null,anchors:new Map(),lastDepth:0};
 scene.volumePlanet=state;state.unitSet=new Set(scene.units);
 // Fixed 65% terrain-only resolution by the owner's explicit choice. UI and sprites remain full resolution.
 state.terrainScale=.65;
 const dock=document.createElement('div');dock.id='render-controls';
 const details=document.createElement('details');details.id='graphics-controls';details.className='panel';
 const summary=document.createElement('summary');summary.textContent='Графика';details.append(summary);
 const grid=document.createElement('div');grid.className='graphics-grid';details.append(grid);
 attachVolumeFinish(scene,grid);const fogButton=document.querySelector('#fog-toggle');if(fogButton)grid.append(fogButton);
 const lock=document.createElement('button');lock.type='button';lock.id='camera-lock-toggle';lock.className='panel';lock.dataset.effect='cameraLock';lock.textContent='Фиксация камеры';lock.title='Строго держать героя в центре вместо мягкого следования';
 lock.onclick=()=>{graphicsSettings.set('cameraLock',!graphicsSettings.enabled('cameraLock'));lock.blur();};const unsubscribeLock=graphicsSettings.subscribe(s=>lock.setAttribute('aria-pressed',String(s.cameraLock)));scene.events.once('shutdown',unsubscribeLock);
 dock.append(lock,details);document.body.append(dock);attachVolumeTouchControls(scene,state,dock);
 scene.events.once('shutdown',()=>{if(fogButton)document.body.append(fogButton);dock.remove();});
 const coopLink=document.querySelector('.coop-entry');if(coopLink){coopLink.href='?world=volume&coop=online&seed='+scene.seed;coopLink.textContent='Кооп';}scene.journey={view:null,trackSurface:o=>o,save:()=>null};
 state.starterDeposits=createVolumeStarterDeposits(world);state.natural=new Map();state.naturalOverrides=new Map();state.natureRegion='';state.natureAnchor=null;state.pendingNature=[];state.natureWorker=null;state.natureToken=0;state.naturePrepareMs=0;state.natureRetiring=[];
 state.rebuildCollision=()=>{world.collideActor=createVolumeCollisionIndex(world,scene.props);};state.rebuildCollision();
 const installNature=(props,key)=>{
  const next=new Map();
  for(const p of props){const id=propId(p);if(next.has(id))continue;let q=state.natural.get(id);
   if(q){Object.assign(q,p);state.natural.delete(id);}else{q=p;scene.props.push(q);}next.set(id,q);
  }
  for(const p of state.natural.values()){
   const i=scene.props.indexOf(p);if(i>=0)scene.props.splice(i,1);
   if(state.naturalOverrides.get(propId(p))===0||!p.view?.scene||key==='underground'){p.view?.destroy();p.marker?.destroy();p.portMarker?.destroy();p.crystalLight?.destroy();}
   else state.natureRetiring.push({prop:p,at:performance.now()});
  }
  state.natural=next;state.pendingNature=[...next.values()].filter(p=>!p.view?.scene).sort((a,b)=>vlength(vsub(a.volumeApprox??=volumeUnitCenter(world,a),actor.position))-vlength(vsub(b.volumeApprox??=volumeUnitCenter(world,b),actor.position)));scene.oreCells=[...next.values()].filter(p=>p.kind==='deposit');state.rebuildCollision();
 };
 state.syncNature=(raw=null)=>{
  let changed=false;
  if(raw)for(const [id,p] of Object.entries(raw)){if(state.naturalOverrides.get(id)!==p.hp){state.naturalOverrides.set(id,p.hp);changed=true;}}
  const depth=volumeDepth(world,actor.position),key=depth<60?'surface':'underground',radius=volumeNatureRadius(scene.scale.width,scene.scale.height),radiusChanged=radius!==state.natureRadius;
  if(!changed&&!radiusChanged&&key===state.natureRegion&&state.natureAnchor&&vlength(vsub(actor.position,state.natureAnchor))<140)return;
  state.natureRadius=radius;state.natureRegion=key;state.natureAnchor=[...actor.position];const token=++state.natureToken;
  if(key==='underground'){installNature([],key);return;}
  if(typeof Worker!=='undefined'){
   if(!state.natureWorker)try{
    state.natureWorker=new Worker(new URL('./volume-prop-worker.js',import.meta.url),{type:'module'});
    state.natureWorker.onmessage=({data})=>{if(data.token!==state.natureToken||state.natureRegion!=='surface')return;
     if(data.error){console.warn('Volume nature preparation',data.error);state.natureWorker?.terminate();state.natureWorker=null;state.natureAnchor=null;return;}
     state.naturePrepareMs=data.ms;installNature([...state.starterDeposits,...data.props],'surface');};
    state.natureWorker.onerror=()=>{state.natureWorker?.terminate();state.natureWorker=null;state.natureAnchor=null;};
   }catch{}
   if(state.natureWorker){state.natureWorker.postMessage({token,seed:world.seed,position:actor.position,revision:state.worldEditRevision??0,raw:serializePlanetVolume(world),overrides:[...state.naturalOverrides],radius});return;}
  }
  installNature([...state.starterDeposits,...volumeSurfaceProps(world,actor.position,state.naturalOverrides,radius)],key);
 };
 state.streamNature=()=>{
  const started=performance.now();
  for(let i=0;i<18&&state.pendingNature.length;i++){const p=state.pendingNature.shift();if(state.natural.get(propId(p))===p&&!p.view?.scene){p.volumeBorn=performance.now();scene.drawProp(p);}if(i>=4&&performance.now()-started>4)break;}
  state.natureRetiring=state.natureRetiring.filter(({prop:p,at})=>{const progress=(performance.now()-at)/220;if(progress>=1||!p.view?.scene){p.view?.destroy();p.crystalLight?.destroy();return false;}positionProp(p);p.view.setAlpha(1-progress);return true;});
 };
 function size(){const w=scene.scale.width,h=scene.scale.height;state.logicalWidth=w;state.logicalHeight=h;
  // The terrain itself is pixel art. Render it at 65% with nearest sampling,
  // while all artwork, UI and cursor projection remain at the full resolution.
  const scale=state.terrainScale??.65,tw=Math.ceil(w*scale),th=Math.ceil(h*scale);
  if(canvas.width!==tw||canvas.height!==th){canvas.width=tw;canvas.height=th;}
 }
 const resize=()=>size();scene.scale.on('resize',resize);
 scene.events.once('shutdown',()=>{scene.scale.off('resize',resize);renderer.destroy();state.natureWorker?.terminate();for(const {prop:p} of state.natureRetiring)p.view?.destroy();canvas.remove();document.body.classList.remove('volume-world');});
 size();renderer.update(actor.position);
 const oldStatus=scene.updateStatus.bind(scene),oldSelect=scene.select.bind(scene);
 const updateCamera=(dt=16)=>{
  size();state.orbit.advance(dt);cameraSettings.yaw=state.orbit.yaw;state.yaw=state.orbit.yaw*Math.PI/180;state.targetYaw=state.orbit.target*Math.PI/180;
  const depth=volumeDepth(world,actor.position),cut=Math.max(0,Math.min(1,(depth-12)/65));
  // Continuous camera framing; opening the visible roof never alters the
  // actual solid density or the player's collision and mining authority.
  state.cutaway+=(cut-state.cutaway)*(1-Math.exp(-dt/180));
  const pitch=Math.PI/4,dist=580;
  state.visualZoom+=(580/state.distance-state.visualZoom)*(1-Math.exp(-dt/105));
  const focus=updateVolumeCameraFollow(state.cameraFollow,state.renderPosition??actor.position,actor.frame.up,dt,scene.walking,graphicsSettings.enabled('cameraLock'));
  state.camera=makePlanetCamera(focus,actor.frame,{yaw:state.yaw,distance:dist,pitch,perspective:.16,zoom:state.visualZoom,width:state.logicalWidth,height:state.logicalHeight});
  state.camera.cutaway=state.cutaway;state.camera.fog=fogPreference.enabled;state.camera.grade=graphicsSettings.enabled('grade');state.camera.grain=graphicsSettings.enabled('grain');
  if(state.cutaway>.06){
   const feet=actor.position,epsilon=5,normal=vnorm([0,1,2].map(i=>{const a=[...feet],b=[...feet];a[i]-=epsilon;b[i]+=epsilon;return sampleVolumeDensity(world,a)-sampleVolumeDensity(world,b);}));
   const dn=vdot(normal,actor.frame.up),tangent=vsub(normal,vscale(actor.frame.up,dn));
   const slope=dn>.45?vscale(tangent,-Math.min(1/dn,.58/Math.max(.001,vlength(tangent)))):[0,0,0];
   state.cutSlope=vadd(state.cutSlope,vscale(vsub(slope,state.cutSlope),1-Math.exp(-dt/240)));
  }else state.cutSlope=[0,0,0];
  state.camera.cutSlope=state.cutSlope;
  return state.camera;
 };
 const orbit=(key,sign)=>scene.input.keyboard.on('keydown-'+key,event=>{if(!event.repeat&&!scene.inBag)state.orbit.turn(sign);});
 orbit('Q',-1);orbit('E',1);
 scene.input.on('wheel',(_pointer,_objects,_dx,dy)=>{if(!scene.inBag)state.distance=Math.max(300,Math.min(1150,state.distance+Math.sign(dy)*65));});
 function anchor(p){
  const k=p.kind+':'+p.x+':'+p.y+':'+p.w+':'+p.h;let point=state.anchors.get(k);
  if(!point){point=volumeUnitCenter(world,p,{accurate:true});state.anchors.set(k,point);if(state.anchors.size>3000)state.anchors.delete(state.anchors.keys().next().value);}
  return point;
 }
 function positionProp(p,dt=16,time=scene.time.now){
  const v=p.view;if(!v?.scene)return;const depth=state.frameDepth??volumeDepth(world,actor.position),approx=p.volumeApprox??=volumeUnitCenter(world,p);
  if(!approx||depth>=45||vlength(vsub(approx,actor.position))>(state.natureRadius??1850)+180||vdot(vnorm(approx),vsub(state.camera.eye,approx))< -20){v.setVisible(false);p.marker?.setVisible(false);p.portMarker?.setVisible(false);p.crystalLight?.setVisible(false);p.cargoView?.setVisible(false);return;}
  const point=anchor(p),proj=projectPlanetPoint(state.camera,point);
  const margin=290*(proj?.scale??1)+30;
  const visible=depth<45&&p.volumeGrid&&p.kind!=='cave'&&p.hp!==0&&Boolean(proj)&&proj.x>=-margin&&proj.y>=-margin&&proj.x<=state.camera.width+margin&&proj.y<=state.camera.height+margin&&vlength(vsub(point,actor.position))<(state.natureRadius??1850)+180;
  v.setVisible(visible);if(!visible){p.marker?.setVisible(false);p.portMarker?.setVisible(false);p.crystalLight?.setVisible(false);p.cargoView?.setVisible(false);return;}
  // Respect the original hybrid art rule: rigid large structures use the
  // existing real GPU model; smaller machines use their directional pixel art;
  // flora and rocks retain coherent natural billboards.
  const oldYaw=p.viewYaw;
  if(v.gpuMesh){const yaw=cameraSettings.yaw;
   if(p.kind==='belt'){const dir=p.dir??0,inDir=p.inDir??dir,animated=Boolean(p.powered),signature=dir+':'+inDir+':'+animated;
    if(p.volumeBeltSignature!==signature){createBuildingMeshView(scene,'belt',p.w,p.h,v.x,v.y,p.artHeight??5,{dir,inDir,animated,bodyOnly:animated},v);p.volumeBeltSignature=signature;}
   }
   if(v.gpuMesh.animated||p.viewYaw!==yaw||p.kind==='belt'){updateBuildingMeshView(v,yaw,time);p.viewYaw=yaw;}
  }
  else if(p.viewYaw!==propArtAngle(p,true)&&p.kind!=='deposit'){withYaw(propArtAngle(p,true),()=>createProp(scene,p,false,v));}
  p.crystalLight?.setVisible(false);
  p.volumeScale??={x:v.scaleX,y:v.scaleY};const factor=proj.scale;
  v.setPosition(proj.x,proj.y).setScale(p.volumeScale.x*factor,p.volumeScale.y*factor).setDepth(volumeRenderDepth(state.camera,proj,p.kind==='deposit'?-6000:p.kind==='belt'?-1:0));
  const born=p.volumeNatural&&p.volumeBorn!==undefined?volumeNatureOpacity(performance.now()-p.volumeBorn,vlength(vsub(approx,actor.position))):1;
  p.volumeOpacity=volumePropOpacity(p,scene.player,proj,factor,state.avatarProjection,dt);
  v.setAlpha(born*p.volumeOpacity);
  if(p.kind==='belt'&&v.gpuMesh){const elapsed=Math.min(900,(p.elapsed??0)+(p.powered?Math.max(0,Math.min(80,performance.now()-(p.volumeCargoUpdatedAt??performance.now()))):0));updateSharedBeltCargo(scene,p,cameraSettings.yaw,factor,elapsed,v);}
  if(state.unitSet.has(p)&&(p.viewYaw!==oldYaw||time-(p.volumePaintAt??-Infinity)>33)&&!(p.kind==='belt'&&v.gpuMesh)){p.animTime=time;p.frame=Math.floor(time/90);p.volumePaintAt=time;const aim=state.turretVisuals?.get(p.id);if(aim){const screen=projectPlanetFacing(state.camera,point,aim.direction);p.volumeVisualAngle=Math.atan2(screen.y,screen.x);p.volumeVisualShotAt=aim.time;}withYaw(p.viewYaw??cameraSettings.yaw,()=>paintEquipment(p,p.volumeVisualAngle??p.aimAngle));}
  if(p.marker){p.marker.setVisible(!(p.kind==='belt'&&v.gpuMesh)).setPosition(proj.x,proj.y-(p.kind==='turret'?18*factor:0)).setScale(factor).setDepth(v.depth+.15).setAlpha(v.alpha);}
  if(p.portMarker){p.portMarker.setVisible(p.kind!=='dock'||!p.routeTo).setPosition(proj.x,proj.y).setScale(factor).setDepth(v.depth+.2).setAlpha(v.alpha);}
  p.front=proj.y+v.displayHeight*.2;p.top=proj.y-v.displayHeight*.75;p.halfWidth=v.displayWidth*.5;
 }
 scene.getCell=pointer=>{
  if(!state.camera||volumeDepth(world,actor.position)>40)return null;const ray=planetScreenRay(state.camera,pointer.x,pointer.y),hit=raycastVolume(world,ray.origin,ray.direction,1800);
  if(!hit)return null;return canonicalVolumeCell(hit.point);
 };
 scene.targetUnit=(allowGroundFallback=true)=>{
  const pointer=scene.input.activePointer;if(!scene.pointerInGame)return null;const under=scene.units.filter(p=>p.view?.visible&&(p.view.gpuMesh?meshContainsScreenPoint(p.view,pointer.x,pointer.y):Boolean(p.view.input?.hitArea?.contains((pointer.x-p.view.x)/p.view.scaleX+p.view.displayOriginX,(pointer.y-p.view.y)/p.view.scaleY+p.view.displayOriginY))));
  const visible=under.sort((a,b)=>b.view.depth-a.view.depth)[0];if(visible||!allowGroundFallback)return visible??null;const cell=scene.getCell(pointer);return cell&&scene.units.find(p=>volumeFootprintCells(p).some(c=>c.x===cell.x&&c.y===cell.y));
 };
 scene.near=(p,range=78)=>{if(!p)return false;return volumeDistanceToFootprint(actor.position,p,world.radius)<=range;};
 scene.placementError=cell=>{
  if(!cell)return 'Выбери участок на поверхности';
  if(volumeDepth(world,actor.position)>24)return 'Наземная постройка требует поверхности';
  const p=scene.ghost;if(!p)return 'Выбери постройку';const {x,y}=cell,{w,h,kind}=p,placed={...p,x,y,volumeGrid:true};
  if(!volumeBuildAvailable(kind))return 'Отложено до следующего этапа разработки';
  if(vlength(vsub(volumeUnitCenter(world,placed),actor.position))>160)return 'Слишком далеко';
  if(!volumeFootprintLevel(world,placed,7))return 'Нужна ровная площадка';

  if(scene.props.some(q=>q.kind!=='deposit'&&q.kind!=='cave'&&q.hp!==0&&volumeFootprintsOverlap(placed,q)))return 'Место занято';
  if(kind!=='belt'&&volumeDistanceToFootprint(actor.position,placed,world.radius)<9)return 'Отойди от клетки';
  return '';
 };
 scene.drawProp=p=>{if(p.kind==='cave')return;createProp(scene,p,false);positionProp(p);};
 scene.updateStatus=()=>{oldStatus();const depth=Math.round(volumeDepth(world,actor.position)),heat=Math.round(volumeTemperature(world,actor.position));document.getElementById('game-status').textContent=(depth>12?'Недра · глубина '+depth:'Сферическая поверхность · высота '+Math.round(-depth))+' · '+heat+'°C · R '+world.radius;};
 scene.select=(kind,force=false)=>{if(kind&&!volumeBuildAvailable(kind)){scene.message('Эта постройка пока недоступна');return;}oldSelect(kind,force);scene.grid.setVisible(false);};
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
  if(hit&&vlength(vsub(hit.point,actor.position))<75)return {...hit,fromPointer:true};
  const origin=vadd(actor.position,vscale(actor.frame.up,16)),direction=vnorm(vadd(actor.frame.forward,vscale(actor.frame.up,-.35)));
  hit=raycastVolume(world,origin,direction,68);return hit&&vlength(vsub(hit.point,actor.position))<75?hit:null;
 }
 scene.mine=()=>{if(scene.inBag||scene.building||state.mining)return;
  const pointer=scene.input.activePointer,target=[...state.natural.values()].filter(p=>p.kind!=='deposit'&&p.view?.visible&&pointer.x>p.view.x-p.halfWidth&&pointer.x<p.view.x+p.halfWidth&&pointer.y>p.top&&pointer.y<p.front&&scene.near(p,65)).sort((a,b)=>b.front-a.front)[0];
  if(target&&state.dispatch){state.dispatch('volume-mine',{targetId:propId(target),direction:vnorm(vsub(anchor(target),actor.position))});return;}
  const hit=miningTarget();if(!hit){scene.message('Наведи на породу в пределах досягаемости');return;}if(state.dispatch){state.dispatch('volume-mine',{direction:vnorm(vsub(hit.point,vadd(actor.position,vscale(actor.frame.up,16))))});return;}state.mining={hit,elapsed:0};};
 scene.firePlayer=pointer=>{
  if(!scene.equipped){scene.message('H — экипировать карабин');return;}
  if(!state.dispatch||!state.camera||scene.time.now<(state.nextShotAt??0))return;
  const origin=vadd(actor.position,vscale(actor.frame.up,14)),enemy=state.aimEnemy?.(pointer);let direction;
  if(enemy)direction=vnorm(vsub(vadd(enemy.position,vscale(vnorm(enemy.position),12)),origin));
  else{const ray=planetScreenRay(state.camera,pointer.x,pointer.y),den=vdot(ray.direction,actor.frame.up);
   if(Math.abs(den)>.001){const t=vdot(vsub(origin,ray.origin),actor.frame.up)/den;if(t>0){const target=vadd(ray.origin,vscale(ray.direction,t));direction=vnorm(vsub(target,origin));}}
  }
  const aimed=direction??actor.facingWorld??actor.frame.forward;orientVolumePlayer(actor,aimed);state.dispatch('volume-fire',{direction:aimed});state.shotAt=scene.time.now;state.nextShotAt=scene.time.now+VOLUME_PLAYER_SHOT_INTERVAL;
 };
 scene.drawCellPreview=()=>{
  scene.cellPreview.clear();const hit=state.aim;
  if(scene.building&&scene.ghost){const cell=scene.pointerInGame?scene.getCell(scene.input.activePointer):null;if(cell){const p=scene.ghost,q=projectPlanetPoint(state.camera,volumeUnitCenter(world,{...p,x:cell.x,y:cell.y,volumeGrid:true}));if(q){if(p.view.gpuMesh){if(p.kind==='belt'&&p.previewDir!==p.dir){createBuildingMeshView(scene,'belt',p.w,p.h,p.view.x,p.view.y,p.artHeight??5,{dir:p.dir,inDir:p.dir},p.view);p.previewDir=p.dir;}updateBuildingMeshView(p.view,cameraSettings.yaw);}else if(p.viewYaw!==propArtAngle(p,true)){withYaw(propArtAngle(p,true),()=>createProp(scene,p,false,p.view));}p.ghostScale??={x:p.view.scaleX,y:p.view.scaleY};p.view.setVisible(true).setPosition(q.x,q.y).setScale(p.ghostScale.x*q.scale,p.ghostScale.y*q.scale).setDepth(19000);p.view.setAlpha(scene.placementError(cell)?.4:.85);}}else scene.ghost.view.setVisible(false);}
  else if(scene.pointerInGame&&state.hoverUnit?.view?.visible){const p=state.hoverUnit,v=p.view,scale=v.scaleX/(p.volumeScale?.x??v.scaleX),width=Math.max(p.w,p.h)*scale;scene.cellPreview.lineStyle(1.5,0xf1ba87,.90).strokeEllipse(v.x,v.y,width*.86,width*.42);}
  else if(scene.pointerInGame&&hit?.fromPointer){const q=projectPlanetPoint(state.camera,hit.point);if(q)scene.cellPreview.lineStyle(2,0xd7d1aa,.86).strokeCircle(q.x,q.y,7);}
 };
 state.update=(time,delta)=>{
  const dt=Math.min(delta,50),keys=scene.keys,touch=volumeTouchAxes(state.touchMove??{x:0,y:0}),x=scene.inBag?0:(Number(keys.D.isDown||keys.RIGHT.isDown)-Number(keys.A.isDown||keys.LEFT.isDown)||touch.x),y=scene.inBag?0:(Number(keys.W.isDown||keys.UP.isDown)-Number(keys.S.isDown||keys.DOWN.isDown)||-touch.y),moving=Math.hypot(x,y)>0;
  // Canonical radial actor, not a 2D map boundary or teleport.
  const priorActor=[...actor.position];const traveled=state.sessionStep?state.sessionStep(dt,x,y):stepVolumePlayer(world,actor,{x,y,yaw:state.yaw},dt);scene.walking=state.sessionStep?Boolean(state.renderMoving):moving&&traveled>.1;scene.health=actor.health;
  const movementDelta=vsub(actor.position,priorActor);if(vlength(movementDelta)>.05&&moving)state.moveFacingWorld=vnorm(movementDelta);const p=radialToVolumeGrid(actor.position);scene.position=p;state.syncNature();
  if(moving){state.mining=null;}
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
  state.frameDepth=volumeDepth(world,actor.position);const surface=state.frameDepth<30;
  // Same actual factory, power, recipes, buffers, research and inventory as
  // the existing scene. Far away, the original district keeps simulating.
  if(!state.sessionStep){scene.advanceBase(time,delta,!surface);actor.health=scene.health;}
  updateCamera(dt);renderer.update(actor.position);const caveLights=state.drawCaveDecor?.()??[];
  renderer.render(state.camera,actor.position,state.collectVolumeLights?.(time,caveLights)??caveLights);state.streamNature();
  const avatar=state.avatarProjection=projectPlanetPoint(state.camera,state.renderPosition??actor.position);if(avatar){scene.facing=projectPlanetFacing(state.camera,state.renderPosition??actor.position,actor.facingWorld??actor.frame.forward);const shotAge=time-(state.shotAt??-Infinity);placeActor(scene.player,{x:avatar.x,y:avatar.y},scene.facing,false,{equipment:state.mining||state.serverMining?'drill':scene.equipped?'carbine':null,gear:scene.gear,moving:scene.walking,gait:state.renderGait,walkPhase:state.renderWalkPhase,moveFacing:state.moveFacingWorld?projectPlanetFacing(state.camera,state.renderPosition??actor.position,state.moveFacingWorld):scene.facing,mining:state.mining?state.mining.elapsed/1100:(state.serverMining??0)/1100,time,occlusion:true,aiming:shotAge>=0&&shotAge<VOLUME_PLAYER_AIM_HOLD,recoil:Math.max(0,1-shotAge/180)});scene.player.setScale(avatar.scale).setDepth(volumeRenderDepth(state.camera,avatar,.01));}
  for(const p of scene.props)positionProp(p,dt,time);state.drawVolumeShadows?.(time);
  if(state.orbit.yaw===state.orbit.target&&!scene.inBag&&!scene.walking&&delta<21)warmEquipmentArt(scene);
  for(const e of scene.enemies??[]){const point=volumeUnitCenter(world,{x:e.x,y:e.y,w:0,h:0,volumeGrid:true}),q=projectPlanetPoint(state.camera,point);if(e.view?.scene)e.view.setVisible(surface&&Boolean(q)).setPosition(q?.x??0,q?.y??0).setDepth(10000+state.camera.far-(q?.z??0));}
  state.drawPeers?.(time);state.drawCombat?.(time,dt);state.drawAtmosphere?.(time);state.drawVolumeLights?.(time);
  scene.effects?.setVisible(false);if(time-(state.lastAimAt??-Infinity)>60||!state.aim&&scene.pointerInGame){state.lastAimAt=time;state.aim=miningTarget();state.hoverUnit=scene.pointerInGame&&!scene.building?scene.targetUnit(false):null;}scene.drawCellPreview();
  if(time-state.lastUI>200){state.lastUI=time;scene.updateStatus();if(state.mining)document.getElementById('hint').textContent='Выработка породы · '+Math.round(state.mining.elapsed/gearMiningTime(scene.gear,1100)*100)+'%';else if(scene.building)document.getElementById('hint').textContent=scene.placementError(scene.getCell(scene.input.activePointer))||'ЛКМ — поставить';else document.getElementById('hint').textContent=state.aim?'F — копать '+(MATERIALS[state.aim.material]?.short??'порода'):'WASD — ходьба · Space — прыжок · Q/E — камера · F — копать';}
 };
 state.serialize=()=>({volumeWorld:serializePlanetVolume(world),volumePlayer:serializeVolumePlayer(actor)});
 updateCamera();renderer.render(state.camera,actor.position);scene.updateStatus();
 attachVolumeCombatVisual(scene,state);attachVolumeCaveDecor(scene,state);attachVolumeAtmosphere(scene,state);attachVolumeLighting(scene,state,anchor);attachVolumeShadows(scene,state,anchor);if(volumeSessionRequested())attachVolumeSession(scene,state);
 return state;
}
