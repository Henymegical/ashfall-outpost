import {volumePropHorizon,volumeDistanceMemo} from '../shared/simulation/volume-spatial-memo.js';
import {createVolumePlacementSuggestion,UNEVEN_VOLUME_SITE} from './volume-placement-suggestion.js';
import {makeVolumePhysicalDollyCamera} from './volume-physical-dolly-camera.js';
import {createVolumeHumanPoseView,prepareVolumeHumanPose,finishVolumeHumanPose,hideVolumeHumanPose} from './volume-player-visual.js';
import {projectVolumeHumanPose} from './volume-human-projection.js';
import {createInteriorCameraRig,blendVolumeInteriorCamera,stabilizeVolumeCameraScale,safeVolumeInteriorLens,safeVolumeExteriorCamera,pickInteriorRock,INTERIOR_PITCH} from './volume-interior-camera.js';
import {attachVolumeSolarPreview} from './volume-solar-preview.js';
import {resolveVolumeHeadlamp,createVolumeCaveExposure} from './volume-cave-exposure.js';
import {createVolumeStarExposure} from './volume-star-exposure.js';
import {createVolumeStarCasters} from './volume-star-casters.js';
import {volumeStarAir,volumeStarTint,starTintHex,volumeLocalStarCut,volumeStarShadowNeeded,volumeStarShadowStrength} from './volume-star-visual.js';
import {volumeStarDirection,volumeStarIllumination,volumeSolarPhase} from '../shared/simulation/volume-star-light.js';
import {volumeEcologyReadout} from './volume-ecology-status.js';
import {attachOrbitalSurvey,orbitalSurveyCamera} from './volume-orbital-survey.js';
import {volumeRaidReturn} from './volume-raid-return.js';
import {volumeRaidDefenseStatus} from './volume-raid-notice.js';
import {volumeSaveKey,volumeTestRequested} from './volume-test-access.js';
import {loadLocalCampaignSave} from './volume-campaign-storage.js';
import {attachVolumeRiftVisual} from './volume-rift-visual.js';
import {missionDepartureVisual} from '../shared/simulation/volume-mission-yard.js';
import {attachVolumeWaterNavigation} from './volume-water-navigation.js';
import {volumeFurnaceClearance,volumeFurnaceRate,volumeCoolerPreview} from '../shared/simulation/volume-thermal.js';
import {volumeHeadPreview,headPreviewMessage,drawVolumeHeadPreview} from './volume-head-preview.js';
import {withUndergroundHeadCollision} from '../shared/simulation/volume-underground-head.js';
import {attachVolumeHaulVisual} from './volume-haul-visual.js';
import {volumeHaulUnlocked} from '../shared/simulation/volume-haul-match.js';
import {attachVolumeParticles} from './volume-particle-effects.js';
import {createVolumeBeltBatch} from './volume-belt-batch.js';
import {createVolumeBeltPoseCache,beginVolumeBeltPoseFrame,reusableVolumeBeltWorldPose,rememberVolumeBeltWorldPose} from './volume-belt-pose-cache.js';
import {createVolumeRigidBatch} from './volume-rigid-batch.js';
import {bindVolumeSurfaceDepthGraphics} from './volume-depth-graphics.js';
import {createVolumeSurfaceDepthPass,bindVolumeSurfaceDepthSprite,volumeSurfaceSupportNormal} from './volume-surface-depth.js';
import {PixelBrush,PIXEL_SIZE} from './pixel-brush.js';
import {attachVolumeOreStream} from './volume-ore-stream.js';
import {volumeFogAmount,applyVolumeGraphicsFog} from './volume-distance-fog.js';
import {applyVolumeImageFog} from './volume-fog-pipeline.js';
import {volumeOutputGeometry,projectVolumeOutput,volumeOutputRaster} from './volume-output-visual.js';
import {createVolumeGroundCache} from './volume-ground-cache.js';
import {advanceDrillMotion} from './drill-motion.js';
import {relayBeaconOn} from './relay-visual.js';
import {smeltingJob} from '../shared/simulation/materials.js';
import {totalCargo} from '../shared/simulation/inventory.js';
import {VOLUME_POWER_RADIUS,volumeBatteryChargeFraction,volumeBatteryMode} from '../shared/simulation/volume-power.js';
import {attachVolumeDevCamera,devCameraPose,devCameraNear,devCameraMovementYaw,advanceVolumeFreeCamera,volumeMovementHeading} from './volume-dev-camera.js';
import {attachVolumePauseMenu} from './volume-pause-menu.js';
import {attachVolumeCaveNavigation} from './volume-cave-navigation.js';
import {pickCaveRock} from './volume-cave-picking.js';
import {VOLUME_SURFACE_BIOMES,VOLUME_CAVE_BIOMES,surfaceBiomeAt,caveBiomeAt} from '../shared/simulation/volume-biome.js';
import {volumeTerraformGuard,volumeTerraformMask,volumeBrushAim,volumeBrushPointerTarget,VOLUME_BRUSH_RADII,VOLUME_BRUSH_INTERVAL,VOLUME_BRUSH_REACH,volumeCaveFillGuard,VOLUME_CAVE_FILL_RADII,VOLUME_CAVE_FILL_REACH,VOLUME_CAVE_FILL_INTERVAL} from '../shared/simulation/volume-leveling.js';
import {volumeChartArtYaw,volumeGroundFootprint,projectVolumeFootprint,volumeChartScale,bodyQuarterTurn,volumeChartAxes,volumeChartPose,volumeArtGroup} from './volume-chart-art.js';
import {volumeBuildingProjection,volumeBeltWarp,volumeBeltSlopeBand,volumeModelRayDistance,updateVolumeDirectBeltPose} from './volume-building-projection.js';
import {attachVolumeShadows} from './volume-shadows.js';
import {attachVolumeTouchControls,volumeTouchAxes} from './volume-touch-controls.js';
import {VOLUME_PLAYER_SHOT_INTERVAL,VOLUME_PLAYER_AIM_HOLD} from '../shared/simulation/volume-combat.js';
import {volumeNatureRange,volumeNatureOpacity,volumeHorizonFade,volumeDistanceFade,volumeSurfaceFade,volumeExteriorFade,volumeRetirementOpacity,volumeEditsAffectNature,volumeUnsupportedNature,filterVolumeNature,volumeNatureRequestCurrent,volumeNaturePreparation,sortVolumeNatureQueue,volumeNatureViewChanged,scanVolumeNatureQueue} from './volume-nature-stream.js';
import {createVolumeCameraFollow,updateVolumeCameraFollow,volumeEntranceCutaway,advanceVolumeCaveLens} from './volume-camera-follow.js';
import {createVolumeMissionView,beginVolumeMissionView,advanceVolumeMissionView,resetVolumeMissionView} from './volume-mission-view.js';
import {attachVolumeLighting} from './volume-lighting.js';
import {attachVolumeAtmosphere} from './volume-atmosphere.js';
import {attachVolumeFinish} from './volume-finish.js';
import {graphicsSettings} from './graphics-settings.js';
import {fogPreference} from './fog-settings.js';
import {attachVolumeCaveDecor} from './volume-cave-decor.js';
import {updateBuildingMeshView,createBuildingMeshView,meshContainsScreenPoint,setVolumeBeltWarp} from './building-mesh-renderer.js';
import {updateSharedBeltCargo} from './shared-belt-renderer.js';
import {volumePropOpacity,volumeRenderDepth} from './volume-occlusion.js';
import {propArtAngle} from './primitives.js';
import {withYaw,Orbit} from './projection.js';
import {attachVolumeCombatVisual} from './volume-combat-visual.js';
import {attachVolumeSession,volumeSessionRequested} from './volume-session.js';
import {volumeSurfaceBrushActor,volumeBrushSurfaceRadius,manualVolumeDigPlan,createPlanetVolume,serializePlanetVolume,planetSurfaceRadius,volumeDepth,volumeTemperature,excavateVolume,naturalMouth,volumeGeology,vlength,vsub,vnorm,vscale,vadd,vdot,sampleVolumeDensity} from '../shared/simulation/planet-volume.js';
import {createVolumePlayer,stepVolumePlayer,serializeVolumePlayer,orientVolumePlayer} from '../shared/simulation/planet-volume-player.js';
import {makePlanetCamera,projectPlanetPoint,planetScreenRay,constrainPlanetCamera,projectPlanetFacing,planetTangentBasis,samePlanetRayCamera} from '../shared/simulation/planet-camera.js';
import {radialToVolumeGrid,canonicalVolumeCell,gridFaceAt,volumeUnitCenter,volumeFootprintLevel,volumePlacementLevel,volumeCrateFollowsTerrain,validVolumeFootprint,volumeDistanceToFootprint,createVolumeCollisionIndex,createVolumeFootprintIndex} from '../shared/simulation/volume-grid.js';
import {volumeSurfaceProps,createVolumeStarterDeposits} from '../shared/simulation/volume-surface.js';
import {volumeChunkKey} from '../shared/simulation/planet-volume.js';
import {propId} from './world.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
import {createVolumeTerrainRenderer} from './planet-volume-renderer.js';
import {cameraSettings} from './projection.js';
import {createProp,placeActor,paintEquipment} from './primitives.js';
import {gameState,CELL} from './world.js';
import {gearMiningTime} from '../shared/simulation/expedition-gear.js';
import {MATERIALS} from '../shared/simulation/materials.js';
import {outputs,slots,items,volumeBuildAvailable,beltInput,outputCell} from './factory.js';
import {BUILD_RANGE} from '../shared/simulation/actions.js';

export function volumeWorldRequested(search=globalThis.location?.search??''){
 return true; // Exostratum has exactly one playable spherical world system.
}
// This adapter is part of the existing Planet scene. The old inventory,
// recipes, factory state and authored sprite assets are still the same;
// only the physical world and projection are replaced in this migration mode.
export function attachVolumePlanet(scene,saved){
 // Read only the opted-in world profile at adapter construction; the
 // worker remains the authority for actor state and replicated excavation.
 let profileWorld=saved?.volumeWorld??{};
 if(!new URLSearchParams(location.search).has('coop'))try{const raw=scene.campaignSelection?loadLocalCampaignSave(localStorage,scene.campaignSelection,volumeTestRequested()):JSON.parse(localStorage.getItem(volumeSaveKey(scene.seed,volumeTestRequested())));if(raw?.version===2&&raw.seed===scene.seed&&raw.volumeWorld?.profile)profileWorld={profile:raw.volumeWorld.profile};}catch{}
 const world=createPlanetVolume(scene.seed,profileWorld),actor=createVolumePlayer(world,saved?.volumePlayer??{}),parent=scene.game.canvas.parentElement;
 const canvas=document.createElement('canvas');canvas.id='exostratum-volume-terrain';canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;image-rendering:pixelated;pointer-events:none;z-index:0';
 document.body.classList.add('volume-world');parent.style.position='relative';parent.insertBefore(canvas,scene.game.canvas);scene.game.canvas.style.position='relative';scene.game.canvas.style.zIndex='1';
 const renderer=createVolumeTerrainRenderer(canvas,world),camera=scene.cameras.main;
 camera.stopFollow();camera.removeBounds();camera.setZoom(1);camera.setScroll(0,0);camera.setBackgroundColor('rgba(0,0,0,0)');
 scene.grid?.setVisible(false);scene.caveLabel?.setVisible(false);
 const state={world,actor,renderer,canvas,camera:null,cameraFollow:createVolumeCameraFollow(),beltPoseCache:createVolumeBeltPoseCache(),missionView:createVolumeMissionView(),orbit:new Orbit(-30),yaw:-Math.PI/6,targetYaw:-Math.PI/6,distance:580,visualZoom:1,cutaway:0,cutSlope:[0,0,0],lastUI:-Infinity,lastStep:0,mining:null,aim:null,anchors:createVolumeGroundCache(),lastDepth:0,interiorEnabled:new URLSearchParams(location.search).get('caveCamera')!=='cut',interiorActive:false,interiorRig:createInteriorCameraRig()};
 scene.volumePlanet=state;scene.player?.destroy();scene.player=createVolumeHumanPoseView(scene);state.unitSet=new Set(scene.units);attachOrbitalSurvey(scene,state);
 const raidNotice=document.createElement('div');raidNotice.id='volume-raid-status';raidNotice.hidden=true;raidNotice.setAttribute('role','status');document.getElementById('game-status').after(raidNotice);scene.events.once('shutdown',()=>raidNotice.remove());
 const ecologyNotice=document.createElement('div');ecologyNotice.id='volume-ecology-status';ecologyNotice.hidden=true;ecologyNotice.title='Накопленное экологическое давление. Шум и работа добычи его повышают; тихая база постепенно восстанавливается. Это не гарантированное время нападения.';ecologyNotice.innerHTML='<span data-eco-label></span><i><b></b></i>';raidNotice.before(ecologyNotice);scene.events.once('shutdown',()=>ecologyNotice.remove());
 const ecoLabel=ecologyNotice.querySelector('[data-eco-label]'),ecoBar=ecologyNotice.querySelector('b');
 let defenceCache=null,defenceAt=-Infinity,defenceKey=null;
 const updateRaidNotice=()=>{const snap=scene.snapshot;if(!snap||snap.phase==='lost'||!snap.hasCore){raidNotice.hidden=true;ecologyNotice.hidden=true;return;}const readout=volumeEcologyReadout(snap.volumeEcology);ecologyNotice.hidden=!readout;if(readout){ecologyNotice.dataset.state=readout.state;ecologyNotice.dataset.warning=String(readout.warning);if(ecoLabel.textContent!==readout.text)ecoLabel.textContent=readout.text;const width=readout.value+'%';if(ecoBar.style.width!==width)ecoBar.style.width=width;}const active=snap.phase==='wave',remaining=Math.max(0,Math.ceil((snap.nextWaveAt-snap.time)/1000));
  const focus=snap.raidFocus,depth=state.frameDepth??volumeDepth(world,actor.position),travel=volumeRaidReturn({focus,position:actor.position,depth,trail:depth>=22?state.caveReturnTrail?.():null}),delta=!travel.cave&&focus?.position?vsub(focus.position,actor.position):null,range=travel.distance??0,noticeWindow=travel.window;
  raidNotice.hidden=!active&&remaining>noticeWindow;if(!raidNotice.hidden){raidNotice.dataset.phase=active?'wave':'warning';const heading=delta&&state.camera?Math.atan2(vdot(delta,state.camera.right),vdot(delta,state.camera.up)):0,arrows=['↑','↗','→','↘','↓','↙','←','↖'],where=delta&&range>100?' · '+(focus?.remote?'промзона':'ядро')+' '+arrows[((Math.round(heading/(Math.PI/4))%8)+8)%8]+' '+Math.round(range)+' м':'';const key=String(focus?.id)+':'+snap.phase+':'+snap.coreHealth;if(!defenceCache||snap.time<defenceAt||snap.time-defenceAt>=1000||key!==defenceKey){defenceCache=volumeRaidDefenseStatus(scene.units,snap.coreHealth,focus,world);defenceAt=snap.time;defenceKey=key;}const defence=defenceCache;raidNotice.dataset.defence=defence.severity;const text=(active?'Атака '+snap.wave+' · угроз '+Object.values(snap.volumeEnemies??{}).filter(e=>e.raid).length:'Фауна приближается · '+remaining+' с')+where+(travel.label?'\n'+travel.label:'')+'\n'+defence.text;if(raidNotice.textContent!==text)raidNotice.textContent=text;}
 };

 // Fixed 65% terrain-only resolution by the owner's explicit choice. UI and sprites remain full resolution.
 state.terrainScale=.65;
 const dock=document.createElement('div');dock.id='render-controls';
 const details=document.createElement('details');details.id='graphics-controls';details.className='panel';
 const summary=document.createElement('summary');summary.textContent='Графика';details.append(summary);
 const grid=document.createElement('div');grid.className='graphics-grid';details.append(grid);
 attachVolumeFinish(scene,grid);const fogButton=document.querySelector('#fog-toggle');if(fogButton)grid.append(fogButton);
 const lock=document.createElement('button');lock.type='button';lock.id='camera-lock-toggle';lock.className='panel';lock.dataset.effect='cameraLock';lock.textContent='Фиксация камеры';lock.title='Строго держать героя в центре вместо мягкого следования';
 lock.onclick=()=>{graphicsSettings.set('cameraLock',!graphicsSettings.enabled('cameraLock'));lock.blur();};const unsubscribeLock=graphicsSettings.subscribe(s=>lock.setAttribute('aria-pressed',String(s.cameraLock)));scene.events.once('shutdown',unsubscribeLock);
 const sectionDev=document.createElement('button');sectionDev.type='button';sectionDev.id='volume-cave-section-dev';sectionDev.className='panel';sectionDev.title='DEV: диагностический срез недр. Не сохраняется как игровой режим.';
 const updateSectionDev=()=>{sectionDev.textContent=state.interiorEnabled?'Срез DEV':'Срез · DEV';sectionDev.setAttribute('aria-pressed',String(!state.interiorEnabled));};
 sectionDev.onclick=()=>{state.interiorEnabled=!state.interiorEnabled;state.interiorRig=createInteriorCameraRig();updateSectionDev();scene.message(state.interiorEnabled?'Обычная камера недр':'DEV: диагностический срез');sectionDev.blur();};updateSectionDev();
 dock.append(sectionDev,lock,details);document.body.append(dock);attachVolumeTouchControls(scene,state,dock);attachVolumeDevCamera(scene,state,dock);attachVolumeSolarPreview(scene,state,dock);attachVolumePauseMenu(scene,state,details);
 state.beginMissionView=id=>{if(graphicsSettings.enabled('cameraLock'))return false;state.missionViewControls={distance:state.distance,orbit:state.orbit.target,yaw:state.devCamera.targetYaw,pitch:state.devCamera.targetPitch,health:actor.health};return beginVolumeMissionView(state.missionView,id);};
 state.resetMissionView=()=>{resetVolumeMissionView(state.missionView);state.missionViewControls=null;};
 scene.events.once('shutdown',()=>{if(fogButton)document.body.append(fogButton);dock.remove();});
 const coopLink=document.querySelector('.coop-entry');if(coopLink){coopLink.hidden=scene.campaignSelection?.serial!=null;coopLink.href='?coop=online&seed='+scene.seed;coopLink.textContent='Кооп';}scene.journey={view:null,trackSurface:o=>o,save:()=>null};
 state.starExposure=createVolumeStarExposure(world);state.caveExposure=createVolumeCaveExposure(world);state.starterDeposits=createVolumeStarterDeposits(world);state.natural=new Map();state.naturalOverrides=new Map();state.natureRegion='';state.natureAnchor=null;state.pendingNature=[];state.natureWorker=null;state.natureWorkerEpoch=-1;state.natureToken=0;state.naturePrepareMs=0;state.natureRetiring=new Map();state.natureViews=new Set();state.natureQueueDrained=false;state.natureBusy=false;state.natureDirty=false;state.natureGeometryRevision=0;state.natureInstalledRevision=-1;
 state.rebuildCollision=()=>{state.buildSiteSearch?.reset();state.placementIndex=null;state.levelGuardCache=null;state.placementLevelCache?.clear();const pos=actor.position;world.collideActor=withUndergroundHeadCollision(createVolumeCollisionIndex(world,scene.props.filter(p=>!p.volumeNatural||vlength(vsub(p.volumeApprox??=volumeUnitCenter(world,p),pos))<850)),()=>scene.snapshot?.volumeHaul?.head);};state.rebuildCollision();
 // Collision ends at the physical support change; the obsolete visual
 // fades at its last actual world anchor rather than jumping into the hole.
 const retireNature=(p,key)=>{
  const i=scene.props.indexOf(p);if(i>=0)scene.props.splice(i,1);state.natureViews.delete(p);
  if(state.naturalOverrides.get(propId(p))===0||!p.view?.scene||(key==='underground'&&volumeSurfaceFade(state.cutaway)<.005)){p.view?.destroy();p.marker?.destroy();p.portMarker?.destroy();p.crystalLight?.destroy();}
  else{p.volumeRetireAnchor=p.volumeLastPoint??anchor(p);state.natureRetiring.set(propId(p),{prop:p,at:performance.now(),alpha:p.view.alpha});}
 };
 state.invalidateNatureGeometry=(dirty,nodes=null)=>{
  if(nodes&&!volumeEditsAffectNature(world,nodes))return;
  state.natureGeometryRevision++;state.natureDirty=true;
  const unsupported=volumeUnsupportedNature(world,state.natural.values(),dirty);
  for(const p of unsupported){state.natural.delete(propId(p));retireNature(p,'surface');}
  if(unsupported.length)state.rebuildCollision();
 };
 state.resetNatureGeometry=()=>{
  state.natureToken++;state.natureGeometryRevision++;state.natureDirty=true;state.natureAnchor=null;
  state.naturalOverrides.clear();state.natureBusy=false;state.natureWorker?.terminate();state.natureWorker=null;state.natureWorkerEpoch=-1;
 };
 const installNature=(props,key)=>{
  const next=new Map();
  for(const p of filterVolumeNature(props,state.naturalOverrides,scene.units)){const id=propId(p);let q=state.natural.get(id);
   if(q){Object.assign(q,p);state.natural.delete(id);}else{const retiring=state.natureRetiring.get(id);if(retiring){q=retiring.prop;Object.assign(q,p);delete q.volumeRetireAnchor;state.natureRetiring.delete(id);if(q.view?.scene)state.natureViews.add(q);}else q=p;scene.props.push(q);}next.set(id,q);
  }
  for(const p of state.natural.values())retireNature(p,key);
  state.natural=next;state.natureInstalledRevision=state.natureGeometryRevision;state.natureQueueDrained=false;state.natureQueueAnchor=[...actor.position];state.natureQueueCursor=0;state.natureQueueRescan=false;state.pendingNature=sortVolumeNatureQueue([...next.values()].filter(p=>!p.view?.scene),p=>p.volumeApprox??=volumeUnitCenter(world,p),actor.position);scene.oreCells=[...next.values()].filter(p=>p.kind==='deposit');state.rebuildCollision();
 };
 state.syncNature=(raw=null)=>{
  let changed=false;
  if(raw)for(const [id,p] of Object.entries(raw)){if(state.naturalOverrides.get(id)!==p.hp){state.naturalOverrides.set(id,p.hp);changed=true;}}
  const depth=volumeDepth(world,actor.position),key=depth>85&&state.cutaway>.94?'underground':'surface',range=volumeNatureRange(scene.scale.width,scene.scale.height),radius=range.preload,radiusChanged=radius!==state.natureRadius;state.natureRange=range;state.natureDirty||=changed;
  if(!state.natureDirty&&!radiusChanged&&key===state.natureRegion&&state.natureAnchor&&vlength(vsub(actor.position,state.natureAnchor))<140)return;
  if(state.natureBusy&&key==='surface')return;
  state.natureRadius=radius;state.natureRegion=key;state.natureAnchor=[...actor.position];state.natureDirty=false;const token=++state.natureToken;
  if(key==='underground'){installNature([],key);return;}
  if(typeof Worker!=='undefined'){
   if(!state.natureWorker)try{
    const worker=state.natureWorker=new Worker(new URL('./volume-prop-worker.js',import.meta.url),{type:'module'});state.natureWorkerEpoch=-1;
    worker.onmessage=({data})=>{if(state.natureWorker!==worker)return;state.natureBusy=false;
     if(data.error){console.warn('Volume nature preparation',data.error);worker.terminate();state.natureWorker=null;state.natureWorkerEpoch=-1;state.natureAnchor=null;return;}
     // Even an obsolete view response confirms the worker's terrain mirror.
     // A newer surface request still uses the normal token/revision gate.
     state.natureWorkerEpoch=data.epoch;if(!volumeNatureRequestCurrent(state,data)){state.natureAnchor=null;return;}
     state.naturePrepareMs=data.ms;installNature([...state.starterDeposits,...data.props],'surface');};
    worker.onerror=()=>{if(state.natureWorker!==worker)return;worker.terminate();state.natureWorker=null;state.natureWorkerEpoch=-1;state.natureAnchor=null;state.natureBusy=false;};
   }catch{}
   if(state.natureWorker){state.natureBusy=true;state.natureWorker.postMessage({token,seed:world.seed,position:actor.position,revision:state.natureGeometryRevision,...renderer.terrainPacket(state.natureWorkerEpoch),overrides:[...state.naturalOverrides],radius});return;}
  }
  installNature([...state.starterDeposits,...volumeSurfaceProps(world,actor.position,state.naturalOverrides,radius)],key);
 };
 const naturePoint=p=>p.volumeApprox??=volumeUnitCenter(world,p);
 let naturePreparation=null;
 function naturePrepareVisible(p){return (naturePreparation??volumeNaturePreparation(state.camera,actor.position,state.visualZoom,state.natureRange)).visible(naturePoint(p));}
 state.streamNature=()=>{
  const moved=!state.natureQueueAnchor||vlength(vsub(actor.position,state.natureQueueAnchor))>48,turned=volumeNatureViewChanged(state.natureQueueCamera,state.camera);
  naturePreparation=volumeNaturePreparation(state.camera,actor.position,state.visualZoom,state.natureRange);
  if(moved||state.natureQueueSortDirty){state.natureQueueSortDirty=false;state.natureQueueAnchor=[...actor.position];sortVolumeNatureQueue(state.pendingNature,naturePoint,actor.position);state.natureQueueCursor=0;state.natureQueueRescan=false;state.natureQueueDrained=false;}
  if(moved||turned){const c=state.camera;state.natureQueueCamera=c?{yaw:c.yaw,pitch:c.pitch,distance:c.distance,width:c.width,height:c.height}:null;if((state.natureQueueCursor??0)>0)state.natureQueueRescan=true;state.natureQueueDrained=false;}
  if(!state.natureQueueDrained){const result=scanVolumeNatureQueue(state.pendingNature,state.natureQueueCursor??0,{valid:p=>state.natural.get(propId(p))===p&&!p.view?.scene,point:naturePoint,preparation:naturePreparation,create:p=>{p.volumeBorn=performance.now();p.volumeLastVisible=p.volumeBorn;scene.drawProp(p);state.natureViews.add(p);}});state.natureQueueCursor=result.cursor;if(result.complete){state.natureQueueDrained=!state.natureQueueRescan;state.natureQueueRescan=false;}}
  for(const [id,{prop:p,at,alpha}] of state.natureRetiring){const progress=(performance.now()-at)/480;if(progress>=1||!p.view?.scene){p.view?.destroy();p.crystalLight?.destroy();state.natureRetiring.delete(id);continue;}positionProp(p);p.view.setAlpha(Math.min(p.view.alpha,volumeRetirementOpacity(alpha,performance.now()-at)));}
  state.natureMetrics={generated:state.natural.size,views:state.natureViews.size,pending:state.pendingNature.length,retiring:state.natureRetiring.size,prepareMs:state.naturePrepareMs,mirrorEpoch:state.natureWorkerEpoch,geometryRevision:state.natureGeometryRevision,installedRevision:state.natureInstalledRevision};
 };
 function size(){const w=scene.scale.width,h=scene.scale.height;state.logicalWidth=w;state.logicalHeight=h;
  // The terrain itself is pixel art. Render it at 65% with nearest sampling,
  // while all artwork, UI and cursor projection remain at the full resolution.
  const scale=state.terrainScale??.65,tw=Math.ceil(w*scale),th=Math.ceil(h*scale);
  if(canvas.width!==tw||canvas.height!==th){canvas.width=tw;canvas.height=th;}
 }
 const resize=()=>size();scene.scale.on('resize',resize);
 scene.events.once('shutdown',()=>{scene.scale.off('resize',resize);renderer.destroy();state.natureWorker?.terminate();for(const {prop:p} of state.natureRetiring.values())p.view?.destroy();canvas.remove();document.body.classList.remove('volume-world');});
 size();renderer.update(actor.position);
 const oldStatus=scene.updateStatus.bind(scene),oldSelect=scene.select.bind(scene);
 const updateCamera=(dt=16,orbitalDt=dt)=>{
  size();state.orbit.advance(dt);cameraSettings.yaw=state.orbit.yaw;state.yaw=state.orbit.yaw*Math.PI/180;state.targetYaw=state.orbit.target*Math.PI/180;
  const depth=volumeDepth(world,actor.position),now=performance.now();
  if(now-(state.cutProbeAt??-Infinity)>75){state.cutProbeAt=now;state.cutProbe=volumeEntranceCutaway(world,actor.position,depth);}
  const cut=state.cutProbe??0;state.caveLens??={covered:false,pending:0};
  const coveredLens=advanceVolumeCaveLens(state.caveLens,cut,dt,depth);
  // Continuous camera framing; opening the visible roof never alters the
  // actual solid density or the player's collision and mining authority.
  state.cutaway+=(cut-state.cutaway)*(1-Math.exp(-dt/180));
  state.interiorActive=state.interiorEnabled&&Boolean(state.caveLens.covered);state.devCamera.interior=state.interiorActive;advanceVolumeFreeCamera(state.devCamera,dt);const pitch=Math.PI/4+state.cutaway*Math.PI/12,dist=580,viewPose=devCameraPose(state.devCamera,state.yaw,pitch,state.cutaway);
  state.visualZoom+=(580/state.distance-state.visualZoom)*(1-Math.exp(-dt/105));
  const locked=graphicsSettings.enabled('cameraLock'),focus=updateVolumeCameraFollow(state.cameraFollow,state.renderPosition??actor.position,actor.frame.up,dt,scene.walking,locked);
  const watch=state.missionView,watchUnit=watch.unitId?scene.units.find(p=>p.id===watch.unitId):null,controls=state.missionViewControls;
  const manual=Boolean(state.missionManualMovement||state.devCamera.dragging||scene.inBag||state.menuOpen||state.cutaway>.25||state.currentManualAction||scene.snapshot?.phase==='wave'||controls&&(actor.health<controls.health||state.distance!==controls.distance||state.orbit.target!==controls.orbit||state.devCamera.targetYaw!==controls.yaw||state.devCamera.targetPitch!==controls.pitch));
  const observation=watch.unitId||watch.strength>0?advanceVolumeMissionView(watch,{focus,unit:watchUnit,point:watchUnit?anchor(watchUnit):null,dt,manual,locked,baseZoom:state.visualZoom}):{focus,zoom:1};
  if(!watch.unitId&&!watch.strength)state.missionViewControls=null;
  const nominalOuter=makePlanetCamera(observation.focus,actor.frame,{yaw:viewPose.yaw,distance:dist,pitch:viewPose.pitch,perspective:.16,near:devCameraNear(state.devCamera,viewPose.pitch,state.cutaway,dist),zoom:state.visualZoom*observation.zoom,width:state.logicalWidth,height:state.logicalHeight});
  const nominalScale=nominalOuter.scale/nominalOuter.distance,visualActor=state.renderPosition??actor.position;
  const approach=state.interiorEnabled?coveredLens:0;
  if(state.interiorBlend==null)state.interiorBlend=approach;
  else state.interiorBlend+=(approach-state.interiorBlend)*(1-Math.exp(-dt/145));
  if(Math.abs(state.interiorBlend-approach)<.005)state.interiorBlend=approach;
  const outerCamera=state.interiorBlend===1?nominalOuter:safeVolumeExteriorCamera(world,nominalOuter,visualActor,nominalScale);
  if(state.interiorEnabled&&state.interiorBlend>0){
   const renderPos=state.renderPosition??actor.position,visualFrame=planetTangentBasis(renderPos,actor.frame.forward),visualHead=vadd(renderPos,vscale(visualFrame.up,15));
   const cameraActor=sampleVolumeDensity(world,visualHead)<0?{position:renderPos,frame:visualFrame}:actor;
   const insideCamera=makeVolumePhysicalDollyCamera(world,cameraActor,state.interiorRig,{yaw:devCameraMovementYaw(state.devCamera,state.yaw),pitch:INTERIOR_PITCH+(state.devCamera?.pitchOffset??0),distance:230/state.visualZoom,pixelsPerUnit:nominalScale,width:state.logicalWidth,height:state.logicalHeight,dt,revision:state.worldEditRevision??0,avoidTight:true});
   state.camera=blendVolumeInteriorCamera(world,outerCamera,insideCamera,state.interiorBlend);
  }else {state.camera=outerCamera;state.interiorRig.dollyLastPosition=[...visualActor];state.interiorRig.dollyDistance=null;state.interiorRig.dollyAnchorHeight=15;}
  if(!state.camera.physicalDolly)state.camera=stabilizeVolumeCameraScale(state.camera,visualActor,nominalScale);if(state.camera.interior&&(!state.camera.stableCave||state.camera.physicalDolly))state.camera=safeVolumeInteriorLens(world,state.camera,visualActor,projectPlanetPoint(state.camera,visualActor)?.scale??nominalScale);state.avatarScale=projectVolumeHumanPose(state.camera,visualActor,true)?.scale??nominalScale;
  const visualSolarClock=state.solarPreview?.advance(scene.snapshot?.solarClock??0,dt??0)??(scene.snapshot?.solarClock??0);state.camera.cutaway=state.cutaway;state.camera.notebook=Boolean(state.interiorMapOpen);state.camera.cutTarget=cut;state.camera.starDirection=volumeStarDirection(visualSolarClock);state.camera.starPhase=volumeSolarPhase(visualSolarClock);state.camera.solarClock=visualSolarClock;state.updateSolarPreviewUI?.();state.camera.starAir=volumeStarAir(actor.position,state.camera.starDirection);state.camera.starShadows=graphicsSettings.enabled('starShadows');state.camera.caveShadows=graphicsSettings.enabled('caveShadows');state.camera.localLights=graphicsSettings.enabled('lights');state.camera.headForward=actor.facingWorld??actor.frame.forward;state.camera.headlamp=resolveVolumeHeadlamp(world,actor.position,state.camera);state.camera.atmosphereTime=performance.now()/1000;state.camera.fog=fogPreference.enabled&&(!state.camera.interior||(state.camera.interiorBlend??1)<.70||depth<45);state.camera.grade=graphicsSettings.enabled('grade');state.camera.grain=graphicsSettings.enabled('grain');
  if(state.cutaway>.06){
   const feet=actor.position,epsilon=5,normal=vnorm([0,1,2].map(i=>{const a=[...feet],b=[...feet];a[i]-=epsilon;b[i]+=epsilon;return sampleVolumeDensity(world,a)-sampleVolumeDensity(world,b);}));
   const dn=vdot(normal,actor.frame.up),tangent=vsub(normal,vscale(actor.frame.up,dn));
   const slope=dn>.45?vscale(tangent,-Math.min(1/dn,.58/Math.max(.001,vlength(tangent)))):[0,0,0];
   state.cutSlope=vadd(state.cutSlope,vscale(vsub(slope,state.cutSlope),1-Math.exp(-dt/240)));
  }else state.cutSlope=[0,0,0];
  state.camera.cutSlope=state.cutSlope;const rear=vsub(state.camera.view,vscale(actor.frame.up,vdot(state.camera.view,actor.frame.up)));state.camera.cutRear=state.cutaway>.12?vnorm(rear):[0,0,0];const orbital=state.campaignLanding?.active?(state.updateCampaignLandingView?.(orbitalDt)??0):state.campaignTransitView?.active?(state.updateCampaignTransitView?.(orbitalDt)??0):(state.updateOrbitalSurvey?.(orbitalDt)??0);if(orbital>0)state.camera=orbitalSurveyCamera(state.camera,actor.position,orbital);state.chartYaws=new Map();state.artGroupPoses=new Map();
  return state.camera;
 };
 const orbit=(key,sign)=>scene.input.keyboard.on('keydown-'+key,event=>{if(scene.keyActionGate(event)&&!scene.inBag&&!state.menuOpen)state.orbit.turn(sign);});
 orbit('Q',-1);orbit('E',1);
 scene.input.on('wheel',(_pointer,_objects,_dx,dy)=>{if(scene.inBag||state.menuOpen)return;state.missionView.unitId=null;if(state.levelMode){state.adjustBrush?.(Math.sign(dy));return;}state.distance=Math.max(300,Math.min(1150,state.distance+Math.sign(dy)*65));});
 function anchor(p){
  const base=p.volumeApprox??=volumeUnitCenter(world,p);
  const entry=state.anchors.getProp(p,base,()=>volumeUnitCenter(world,p,{accurate:true}));p.volumeGroundRevision=entry.revision;
  return entry.point;
 }
 const artAxesCache=new Map(),artAxesProps=new WeakMap(),artGroupCache=new Map(),starCasters=createVolumeStarCasters();
 function artAxes(p,point){const {kind,x,y,w,h,volumeGroundRevision:revision}=p,old=artAxesProps.get(p);
  if(old&&old.kind===kind&&old.x===x&&old.y===y&&old.w===w&&old.h===h&&old.revision===revision)return p.volumeArtAxes;
  const key=[kind,x,y,w,h,revision].join(':');let axes=artAxesCache.get(key);if(!axes){const terrain=kind==='belt'||volumeCrateFollowsTerrain(world,p);axes=volumeChartAxes(world,p,point,{terrain,accurate:terrain});if(artAxesCache.size>=1800)artAxesCache.clear();artAxesCache.set(key,axes);}artAxesProps.set(p,{kind,x,y,w,h,revision});p.volumeArtAxes=axes;return axes;}
 function artFrame(p,point=anchor(p)){
  const face=gridFaceAt(p.x,p.y)?.face??'pz';let base=state.chartYaws?.get(face);if(base===undefined){base=volumeChartArtYaw(state.camera,face);state.chartYaws?.set(face,base);}
  artAxes(p,point);
  const local=volumeChartPose(state.camera,point,p.volumeArtAxes,base),group=volumeArtGroup(p),groupKey=group.variant+':'+(state.worldEditRevision??0),localVariant=group.variant+'-unit-'+p.x+'-'+p.y;
  const localFrame={...local,face,variant:localVariant,bodyYaw:local.yaw+bodyQuarterTurn(p.dir),roll:0,physical:volumeBuildingProjection(state.camera,point,p.volumeArtAxes,p.kind==='belt'?1:Math.SQRT2)};
  if(p.kind!=='belt')return localFrame;
  let reference=artGroupCache.get(groupKey);if(!reference){const ref={kind:p.kind,x:group.x,y:group.y,w:group.size,h:group.size},at=volumeUnitCenter(world,ref,{accurate:true});reference={point:at,axes:volumeChartAxes(world,ref,at,{terrain:true,accurate:true})};if(artGroupCache.size>=1200)artGroupCache.clear();artGroupCache.set(groupKey,reference);}
  // Fit each shared texture to the exact local plane, with a bounded
  // error on the shallow rails. Near grazing angles use an exact local pose.
  let pose=state.artGroupPoses?.get(groupKey);
  if(!pose){const a=volumeChartPose(state.camera,reference.point,reference.axes,base);pose={...a,physical:volumeBuildingProjection(state.camera,reference.point,reference.axes,1)};state.artGroupPoses?.set(groupKey,pose);}
  let warp=volumeBeltWarp(pose.physical,localFrame.physical),variant=group.variant;
  if(!warp){const band=volumeBeltSlopeBand(reference,p.volumeArtAxes),id=groupKey+':slope:'+band.id;variant=group.variant+':slope:'+band.id;let bandPose=state.artGroupPoses?.get(id);
   if(!bandPose){const a=volumeChartPose(state.camera,band.point,band.axes,base);bandPose={...a,physical:volumeBuildingProjection(state.camera,band.point,band.axes,1)};state.artGroupPoses?.set(id,bandPose);}
   pose=bandPose;warp=volumeBeltWarp(pose.physical,localFrame.physical);if(!warp)return localFrame;}
  return {...pose,roll:0,face,variant,bodyYaw:pose.yaw,warp};
 }
 function mechanismState(p,time,ghost=false){
  p.animTime=time;p.frame=Math.floor(time/90);
  const powered=!ghost&&Boolean(p.powered),result={powered};
  if(p.kind==='relay')result.beacon=relayBeaconOn(p);
  else if(p.kind==='machine')result.phase=powered?(p.frame%40)*.32:0;
  else if(p.kind==='furnace'){const rate=volumeFurnaceRate(p);result.active=powered&&Boolean(smeltingJob(p))&&rate>0;result.phase=result.active?p.frame%3:0;result.heatAlert=powered&&rate<.98;}
  else if(p.kind==='cooler'){result.mode=ghost?'off':p.process;result.charge=ghost?0:Math.min(4,p.water??0);}
  else if(p.kind==='repairbay'){result.active=powered&&(p.elapsed??0)>0;result.charge=Math.min(3,Math.floor(((p.ore??0)*3+(p.stone??0))/3));}
  else if(p.kind==='medbay'){result.charge=powered?Math.min(3,Math.floor((p.elapsed??0)/1500)):0;}
  else if(p.kind==='missionyard'){const launch=missionDepartureVisual(p);result.stage=ghost?0:p.missionStage??0;result.mode=ghost?'idle':p.process;result.active=powered&&['working','qualifying','departing'].includes(p.process);result.visible=ghost||launch.visible;result.lift=ghost?0:launch.lift;}
  else if(p.kind==='assembler'){result.active=powered&&(p.elapsed??0)>0;result.phase=result.active?Math.round((.5+.5*Math.sin(time/140))*8)/8:0;result.process=p.process||'wire';}
  else if(p.kind==='battery'){result.charge=ghost?0:Math.ceil(volumeBatteryChargeFraction(p)*3);result.mode=ghost?'off':volumeBatteryMode(p).mode;}
  else if(p.kind==='feeder'){result.active=powered&&totalCargo(p)>0;result.phase=result.active?Math.round(Math.min(1,p.elapsed/900)*8)/8:0;}
  else if(p.kind==='drill'){
   result.active=powered&&Boolean(p.process)&&totalCargo(p)===0;p.drillVisual=advanceDrillMotion(p.drillVisual,time,result.active);
   result.lift=Math.round(p.drillVisual.lift*2)/2;result.spin=Math.round(p.drillVisual.spin*8)/8;
  }else if(p.kind==='turret'){
   const aim=state.turretVisuals?.get(p.id),axes=p.volumeArtAxes;
   if(aim&&axes){const u=axes.up,e=axes.east,south=axes.south??[u[1]*e[2]-u[2]*e[1],u[2]*e[0]-u[0]*e[2],u[0]*e[1]-u[1]*e[0]];p.volumeMechanismAim=Math.atan2(vdot(aim.direction,south),vdot(aim.direction,e));p.volumeVisualShotAt=aim.time;p.volumeVisualAngle=p.volumeMechanismAim;}
   result.aim=p.volumeMechanismAim??0;result.shot=powered&&time-(p.volumeVisualShotAt??-Infinity)<115;
  }
  return result;
 }
 const portCache=new Map();
 function drawPhysicalPort(viewProp,placed,alpha=1){
  if(!placed.volumeGrid||placed.kind==='belt'||!outputs.includes(placed.kind)){viewProp.portMarker?.setVisible(false);viewProp.volumePort=null;return;}
  const key=[placed.x,placed.y,placed.w,placed.h,placed.dir,placed.portLane,state.worldEditRevision??0].join(':');let geometry=portCache.get(key);
  if(!geometry){geometry=volumeOutputGeometry(world,placed);if(!geometry)return;portCache.set(key,geometry);if(portCache.size>512)portCache.delete(portCache.keys().next().value);}
  const marker=viewProp.portMarker??=scene.add.graphics(),projection=projectVolumeOutput(state.camera,geometry);applyVolumeGraphicsFog(marker,viewProp.volumeFog??0);if(!projection){marker.setVisible(false);viewProp.volumePort=null;return;}
  const {tip}=projection,raster=volumeOutputRaster(projection,placed.powered,viewProp.volumeFog??0);marker.setVisible(true).setPosition(tip.x,tip.y).setScale(raster.step).setRotation(0).setDepth(18990).setAlpha(alpha);
  if(marker.volumePortRasterKey!==raster.key){marker.clear();const g=new PixelBrush(marker,1);g.fillStyle(raster.ink,.75).fillPoints(raster.shadow);g.fillStyle(raster.face).fillPoints(raster.local);marker.volumePortRasterKey=raster.key;state.portRasterBuilds=(state.portRasterBuilds??0)+1;}else state.portRasterHits=(state.portRasterHits??0)+1;
  if(placed===viewProp){geometry.depthNormal??=volumeSurfaceSupportNormal(world,geometry.tip);bindVolumeSurfaceDepthGraphics(marker,state,geometry.tip,tip,geometry.depthNormal);}
  else marker.volumeDepthGraphicsInput=null;
  viewProp.volumePort={cell:geometry.cell,dir:geometry.dir,lane:geometry.lane,tip:{x:tip.x,y:tip.y},destination:projection.destination};
 }
 function updatePropMesh(p,v,frame,time,motion){
  const {variant,pitch,roll,yaw,bodyYaw,physical,warp}=frame,dir=p.dir??2,inDir=p.inDir??dir,animated=p.kind==='belt'&&Boolean(p.powered),signature=[variant,p.w,p.h,dir,p.kind==='belt'?inDir:0,animated].join(':');
   if(p.volumeMeshSignature!==signature){withYaw(yaw,()=>createBuildingMeshView(scene,p.kind,p.w,p.h,v.x,v.y,p.artHeight??5,{dir,inDir,animated,bodyOnly:animated,bodyDir:dir,variant,pitch,physical,dynamicPitch:true,mechanism:p.kind!=='belt'},v));p.volumeMeshSignature=signature;if(p.kind==='belt')p.volumeBeltSignature=dir+':'+inDir+':'+animated;}
   const lighting=p.kind!=='belt'&&physical&&p.volumeLastPoint&&p.volumeArtAxes?{point:p.volumeLastPoint,axes:p.volumeArtAxes,star:state.camera.starDirection,shadow:state.phaserStarShadow,localField:state.phaserSurfaceLight,lamps:state.localLampDirections??[],exposure:state.starExposure.sample(p,p.volumeLastPoint,Math.min(35,(p.artHeight??24)*.45))}:null;
   if(lighting||v.gpuMesh.mechanism||v.gpuMesh.animated||p.meshYaw!==yaw||p.meshPitch!==pitch||p.kind==='belt'){updateBuildingMeshView(v,yaw,time,pitch,v.gpuMesh.mechanism?(motion??mechanismState(p,time)):null,physical,lighting);p.meshYaw=yaw;p.meshPitch=pitch;}if(v.gpuMesh?.lit){v.volumeStarTint=[1,1,1];v.volumeStarHex=0xffffff;v.setTint(0xffffff);}p.chartArtYaw=yaw;p.viewYaw=bodyYaw;p.volumeArtPitch=pitch;v.setRotation(roll);if(p.kind==='belt')setVolumeBeltWarp(v,warp??null);
 }
 function updatePositionedBeltCargo(p,v,factor){
  const now=state.frameNow??performance.now(),elapsed=Math.min(900,(p.elapsed??0)+(p.powered?Math.max(0,Math.min(80,now-(p.volumeCargoUpdatedAt??now))):0));
  const cargo=updateSharedBeltCargo(scene,p,p.chartArtYaw??cameraSettings.yaw,factor,elapsed,v);if(cargo)applyVolumeImageFog(cargo,p.volumeFog);
 }
 function positionProp(p,dt=16,time=scene.time.now){
  const v=p.view;if(!v?.scene)return;
  const directBelt=p.kind==='belt'&&v.gpuMesh&&state.directBeltFrame&&state.beltBatch?.enabled&&state.camera.cutaway<.35;
  const priorRigidPose=v.volumeRigidPose;v.volumeDirectRigid=false;v.volumeRigidPose=null;const approx=p.volumeApprox??=volumeUnitCenter(world,p);
  const horizon=approx?volumePropHorizon(approx,state.camera.eye):-Infinity;
  const surfaceAlpha=volumeExteriorFade(state.cutaway),distance=approx?volumeDistanceMemo(approx,actor.position):Infinity,limit=(state.natureRadius??2450)+180;
  if(!approx||surfaceAlpha<.005||distance>limit||horizon< -20){v.setVisible(false);p.marker?.setVisible(false);p.portMarker?.setVisible(false);p.crystalLight?.setVisible(false);p.cargoView?.setVisible(false);return;}
  const revision=state.worldEditRevision??0,worldPose=directBelt?reusableVolumeBeltWorldPose(p,revision):null;
  const point=p.volumeRetireAnchor??worldPose?.point??anchor(p),proj=projectPlanetPoint(state.camera,point),pointDistance=volumeDistanceMemo(point,actor.position);p.volumeLastPoint=point;
  const margin=290*(proj?.scale??1)+30;
  const visible=surfaceAlpha>=.005&&p.volumeGrid&&p.kind!=='cave'&&p.hp!==0&&Boolean(proj)&&proj.x>=-margin&&proj.y>=-margin&&proj.x<=state.camera.width+margin&&proj.y<=state.camera.height+margin&&pointDistance<(state.natureRadius??1850)+180;
  if(v.visible!==visible)v.setVisible(visible);if(!visible){p.marker?.setVisible(false);p.portMarker?.setVisible(false);p.crystalLight?.setVisible(false);p.cargoView?.setVisible(false);return;}
  // Respect the original hybrid art rule: rigid large structures use the
  // existing real GPU model; smaller machines use their directional pixel art;
  // flora and rocks retain coherent natural billboards.
  const oldYaw=p.viewYaw;let rigidPrepared,rigidFrame,rigidMotion;
  if(directBelt){const axes=worldPose?.axes??artAxes(p,point);if(worldPose)state.beltPoseCache.worldHits++;else {state.beltPoseCache.worldMisses++;rememberVolumeBeltWorldPose(p,revision,point,axes);}v.volumeDirectBelt=updateVolumeDirectBeltPose(v.volumeDirectBelt,state.camera,point,axes,p.dir,p.inDir??p.dir,!!p.powered);if(v.rotation!==0)v.setRotation(0);if(v.volumeBeltWarp||!v.volumeBeltRenderBound)setVolumeBeltWarp(v,null);p.chartArtYaw=cameraSettings.yaw;p.viewYaw=cameraSettings.yaw+bodyQuarterTurn(p.dir);p.volumeArtPitch=state.camera.pitch*180/Math.PI;}
  else if(v.gpuMesh){v.volumeDirectBelt=null;
   if(p.kind!=='belt'&&state.rigidBatch?.enabled&&state.surfaceDepthReady&&state.camera.cutaway<.35){
    const axes=artAxes(p,point);rigidMotion=mechanismState(p,time);rigidPrepared=state.rigidBatch.prepare(p,rigidMotion);
    if(rigidPrepared){
     // Exact CPU projection is only required by a local hit/occlusion test,
     // an emissive lens or an actual fading FBO. The GPU uses world axes.
     const pose=priorRigidPose??{};pose.camera=state.camera;pose.point=point;pose.axes=axes;pose.dir=p.dir??2;pose.heightScale=Math.SQRT2;pose.physical=null;pose.projected=null;pose.model=rigidPrepared.model;pose.mechanismVertices=rigidPrepared.mechanismVertices;pose.zOffset=0;v.volumeRigidPose=pose;
     if(v.rotation!==0)v.setRotation(0);if(v.volumeBeltWarp||!v.volumeBeltRenderBound)setVolumeBeltWarp(v,null);p.chartArtYaw=cameraSettings.yaw;p.viewYaw=cameraSettings.yaw+bodyQuarterTurn(p.dir);p.volumeArtPitch=state.camera.pitch*180/Math.PI;
    }
   }
   if(!rigidPrepared||state.rigidBatch.reference){rigidFrame=artFrame(p,point);updatePropMesh(p,v,rigidFrame,time,rigidMotion);}
  }
  else if(p.viewYaw!==propArtAngle(p,true)&&p.kind!=='deposit'){withYaw(propArtAngle(p,true),()=>createProp(scene,p,false,v));}
  p.crystalLight?.setVisible(false);
  p.volumeScale??={x:v.scaleX,y:v.scaleY};const factor=proj.scale*(v.gpuMesh&&!v.gpuMesh.physical&&!directBelt&&!rigidPrepared?(p.volumeChartScale??=volumeChartScale(world,p)):1);
  const sx=p.volumeScale.x*factor,sy=p.volumeScale.y*factor,viewDepth=volumeRenderDepth(state.camera,proj,p.kind==='deposit'?-6000:p.kind==='belt'?-1:0);
  if(v.x!==proj.x||v.y!==proj.y)v.setPosition(proj.x,proj.y);if(v.scaleX!==sx||v.scaleY!==sy)v.setScale(sx,sy);if(v.depth!==viewDepth)v.setDepth(viewDepth);
  const horizonAlpha=volumeHorizonFade(horizon),born=p.volumeNatural&&p.volumeBorn!==undefined?volumeNatureOpacity(performance.now()-p.volumeBorn,distance,state.natureRange):volumeDistanceFade(distance,limit-540,limit-20);
  p.volumeOpacity=p.kind==='belt'?1:volumePropOpacity(p,scene.player,proj,factor,state.avatarProjection,dt);
  const alpha=born*p.volumeOpacity*horizonAlpha*surfaceAlpha;if(v.alpha!==alpha)v.setAlpha(alpha);p.volumeFog=volumeFogAmount(pointDistance,state.camera.cutaway??0,state.camera.fog!==false);const gpuShadow=(directBelt||rigidPrepared)&&state.phaserStarShadow?.frame&&v.alpha>=.998,sunExposure=gpuShadow?1:state.starExposure.sample(p,point,Math.min(35,(p.artHeight??24)*.45));
  if(directBelt){v.volumeDirectBelt.model=state.beltBatch.add(p,point,v.volumeDirectBelt.axes,v.alpha,p.volumeFog,sunExposure);}
  if(rigidPrepared){
   v.volumeDirectRigid=state.rigidBatch.add(rigidPrepared,point,p.volumeArtAxes,v.alpha,p.volumeFog,sunExposure);
   if(!v.volumeDirectRigid&&!state.rigidBatch.reference)updatePropMesh(p,v,rigidFrame??=artFrame(p,point),time,rigidMotion);
  }
  // When the real instanced pass owns the visible model, do not also sample
  // the CPU light field/tint and rebind a Phaser image which will not draw.
  // Every actual fallback (including fading buildings, small belts and missing
  // depth pass) retains the original authorial tint and fog path.
  const directVisual=state.surfaceDepthReady&&((directBelt&&v.volumeDirectBelt?.model)||v.volumeDirectRigid);v.volumeFog=p.volumeFog;v.volumeStarAir=state.camera.starAir;
  if(!directVisual){const tint=volumeStarTint(point,state.camera.starDirection,0,sunExposure,state.surfaceLightField);v.volumeStarTint=tint;if(v.type==='Graphics')applyVolumeGraphicsFog(v,p.volumeFog);else {const rgb=starTintHex(tint);if(v.volumeStarHex!==rgb){v.volumeStarHex=rgb;v.setTint(rgb);}if(v.gpuMesh?.lit&&!v.volumeDirectRigid){v.volumeStarTint=[1,1,1];v.volumeStarHex=0xffffff;v.setTint(0xffffff);}applyVolumeImageFog(v,p.volumeFog);}}
  if(p.kind==='tree'||p.kind==='rock'||p.kind==='crystal'){
   if(p.volumeDepthNormalRevision!==(p.volumeGroundRevision??0)||!p.volumeDepthNormal){p.volumeDepthNormalRevision=p.volumeGroundRevision??0;p.volumeDepthNormal=volumeSurfaceSupportNormal(world,point);}
   bindVolumeSurfaceDepthSprite(v,state,point,p.volumeDepthNormal,proj,0,Math.max(8,Math.min(96,p.artHeight??p.w*.65)));
  }
  if(p.kind==='belt'&&v.gpuMesh)updatePositionedBeltCargo(p,v,factor);
  if(state.unitSet.has(p)&&(p.viewYaw!==oldYaw||time-(p.volumePaintAt??-Infinity)>33)&&!(p.kind==='belt'&&v.gpuMesh)){p.animTime=time;p.frame=Math.floor(time/90);p.volumePaintAt=time;const aim=state.turretVisuals?.get(p.id);if(aim&&!v.gpuMesh?.mechanism&&!v.volumeRigidPose){const screen=projectPlanetFacing(state.camera,point,aim.direction);p.volumeVisualAngle=Math.atan2(screen.y,screen.x);p.volumeVisualShotAt=aim.time;}withYaw(p.viewYaw??cameraSettings.yaw,()=>paintEquipment(p,p.volumeVisualAngle??p.aimAngle));}
  if(p.marker){if(directBelt){if(p.marker.visible)p.marker.setVisible(false);}else{if(p.marker.type==='Graphics')applyVolumeGraphicsFog(p.marker,p.volumeFog);else applyVolumeImageFog(p.marker,p.volumeFog);p.marker.setVisible(!v.gpuMesh?.mechanism&&!v.volumeRigidPose&&!(p.kind==='belt'&&v.gpuMesh)).setRotation(v.rotation??0).setPosition(proj.x,proj.y-(p.kind==='turret'?18*factor:0)).setScale(factor).setDepth(v.depth+.15).setAlpha(v.alpha);}}
  if(directBelt){if(p.portMarker?.visible)p.portMarker.setVisible(false);p.volumePort=null;}else if(state.unitSet.has(p))drawPhysicalPort(p,p,v.alpha);
  p.front=proj.y+v.displayHeight*.2;p.top=proj.y-v.displayHeight*.75;p.halfWidth=v.displayWidth*.5;
 }
 const footprintIndex=()=>state.placementIndex??=createVolumeFootprintIndex(scene.props);
 const surfaceTrace=pointer=>{
  const c=state.camera,rev=state.worldEditRevision??0;
  if(!c||!pointer)return null;
  const cached=state.surfaceTrace;
  if(cached&&cached.x===pointer.x&&cached.y===pointer.y&&cached.rev===rev&&samePlanetRayCamera(cached.camera,c))return cached.hit;
  const ray=planetScreenRay(c,pointer.x,pointer.y),hit=raycastVolume(world,ray.origin,ray.direction,1800+(ray.distanceOffset??0));
  state.surfaceTrace={camera:c,x:pointer.x,y:pointer.y,rev,hit};return hit;
 };
 scene.getCell=pointer=>{
  if(!state.camera||volumeDepth(world,actor.position)>40)return null;const hit=surfaceTrace(pointer);
  if(!hit)return null;return canonicalVolumeCell(hit.point);
 };
 scene.targetUnit=(allowGroundFallback=true)=>{
  const pointer=scene.input.activePointer;if(!scene.pointerInGame)return null;
  let ray,terrainDistance;const under=[];
  for(const p of scene.units){const v=p.view;if(!v?.visible||v.alpha<=.005)continue;
   if(!(v.gpuMesh?meshContainsScreenPoint(v,pointer.x,pointer.y):Boolean(v.input?.hitArea?.contains((pointer.x-v.x)/v.scaleX+v.displayOriginX,(pointer.y-v.y)/v.scaleY+v.displayOriginY))))continue;
   let depth=v.depth;
   const directBelt=v.volumeDirectBelt,pose=v.volumeDirectRigid&&v.volumeRigidPose?v.volumeRigidPose:directBelt;
   if(pose?.model){
    if(!ray){ray=planetScreenRay(state.camera,pointer.x,pointer.y);terrainDistance=surfaceTrace(pointer)?.distance??Infinity;}
    const point=directBelt?vadd(pose.point,vscale(pose.axes.up,.30)):pose.point;
    const hit=volumeModelRayDistance(point,pose.axes,[pose.model.vertices,pose.mechanismVertices??[]],ray,directBelt?1:Math.SQRT2);
    if(hit===null||hit>terrainDistance+2.5)continue;
    const at=vadd(ray.origin,vscale(ray.direction,hit)),q=projectPlanetPoint(state.camera,at);if(!q)continue;depth=volumeRenderDepth(state.camera,q);
   }
   under.push({p,depth});
  }
  const visible=under.sort((a,b)=>b.depth-a.depth)[0]?.p;if(visible||!allowGroundFallback)return visible??null;const cell=scene.getCell(pointer);return cell&&footprintIndex().at(cell,p=>state.unitSet?.has(p)??scene.units.includes(p));
 };
 scene.near=(p,range=78)=>{if(!p)return false;return volumeDistanceToFootprint(actor.position,p,world.radius)<=range;};
 scene.volumeInspectionTarget=(hovered,range)=>{if(hovered&&scene.units.includes(hovered)&&scene.near(hovered,range))return hovered;let nearest=null,d=range;for(const p of scene.units){const distance=volumeDistanceToFootprint(actor.position,p,world.radius);if(distance<=d){nearest=p;d=distance;}}return nearest;};
 state.buildSiteSearch=createVolumePlacementSuggestion();
 scene.placementError=cell=>{
  if(!cell)return 'Выбери участок на поверхности';
  if(volumeDepth(world,actor.position)>24)return 'Наземная постройка требует поверхности';
  const p=scene.ghost;if(!p)return 'Выбери постройку';const {x,y}=cell,{w,h,kind}=p,placed={...p,x,y,volumeGrid:true};
  if(kind==='freight'){if(!volumeHaulUnlocked(scene.snapshot?.research?.volume)||scene.units.some(p=>p.kind==='freight'&&p.hp>0))return 'Доступна одна линия после первой шахты';const h=scene.snapshot?.volumeHaul;if(h&&(h.x!==x||h.y!==y))return 'Восстанови лебёдку на прежней площадке';}else if(!volumeBuildAvailable(kind,scene.snapshot?.research?.volume))return kind==='feeder'?'Сначала завершите подземную автоматизацию':kind==='battery'?'Сначала автоматическая доставка 30 ед. железа':kind==='cooler'?'Сначала доставка 4 порций воды на склад':kind==='assembler'?'Сначала первая шахта и 4 порции меди на складе':['medbay','repairbay'].includes(kind)?'Сначала первая партия железа на складе':'Отложено до следующего этапа разработки';
  if(kind==='missionyard'&&scene.units.some(p=>p.kind==='missionyard'&&p.hp>0))return 'Доступна одна экспедиционная площадка';
  if(vlength(vsub(volumeUnitCenter(world,placed),actor.position))>160)return 'Слишком далеко';
  const levelKey=[kind,x,y,w,h,state.worldEditRevision??0].join(':');state.placementLevelCache??=new Map();
  let level=state.placementLevelCache.get(levelKey);
  if(level===undefined){level=volumePlacementLevel(world,placed);if(state.placementLevelCache.size>=128)state.placementLevelCache.clear();state.placementLevelCache.set(levelKey,level);}
  if(!level)return UNEVEN_VOLUME_SITE;

  if(footprintIndex().some(placed,q=>q.kind!=='deposit'&&q.kind!=='cave'&&q.hp!==0))return 'Место занято';
  if(kind!=='belt'&&volumeDistanceToFootprint(actor.position,placed,world.radius)<9)return 'Отойди от клетки';
  return '';
 };
 scene.drawProp=p=>{if(p.kind==='cave')return;createProp(scene,p,false);state.bindVolumeOre?.(p);positionProp(p);};
 scene.updateStatus=()=>{oldStatus();const depth=Math.round(volumeDepth(world,actor.position)),heat=Math.round(volumeTemperature(world,actor.position));document.getElementById('game-status').textContent=(depth>12?VOLUME_CAVE_BIOMES[caveBiomeAt(world,actor.position)].name+' · глубина '+depth:VOLUME_SURFACE_BIOMES[surfaceBiomeAt(world,actor.position)].name+' · высота '+Math.round(-depth))+' · '+heat+'°C · R '+world.radius;updateRaidNotice();};
 scene.select=(kind,force=false)=>{state.headPlacement=false;state.headPreview=null;if(kind&&!volumeBuildAvailable(kind,scene.snapshot?.research?.volume)&&!(kind==='freight'&&volumeHaulUnlocked(scene.snapshot?.research?.volume))){scene.message('Эта постройка пока недоступна');return;}state.levelMode=false;state.levelCave=false;state.levelHeld=false;state.levelRestore=false;state.levelReference=null;oldSelect(kind,force);scene.grid.setVisible(false);};
 state.toggleLevel=(on=!state.levelMode)=>{
  if(scene.inBag)return;const cave=!volumeSurfaceBrushActor(world,actor.position);
  scene.select(false);state.levelMode=Boolean(on);state.levelCave=Boolean(on&&cave);state.levelRadius=state.levelCave?36:48;state.levelReference=null;state.levelHeld=false;state.levelRestore=false;
  scene.message(on?(state.levelCave?'Засыпка пола · ЛКМ добавляет слой камня':'Выравнивание · зажми ЛКМ на высоте · Shift+ЛКМ — засыпка до исходного рельефа'):'Терраформ отключён');
 };
 state.adjustBrush=sign=>{if(state.levelHeld)return;const sizes=state.levelCave?VOLUME_CAVE_FILL_RADII:VOLUME_BRUSH_RADII,i=sizes.indexOf(state.levelRadius??48);state.levelRadius=sizes[Math.max(0,Math.min(sizes.length-1,i+sign))];state.levelPlanKey=null;};
 function currentLevelPlan(pointer){
  let hit=state.levelCave?(state.camera?.interior?pickInteriorRock(world,actor,state.camera,pointer,{reach:VOLUME_CAVE_FILL_REACH}):state.camera&&renderer.activeCut?pickCaveRock(world,actor,state.camera,pointer,renderer.activeCut,{reach:VOLUME_CAVE_FILL_REACH,isVisible:p=>renderer.isSectionVisible(p,state.camera)}):null):surfaceTrace(pointer);if(!hit)return null;
  if(!state.levelCave){const old=state.levelSurfaceHit,rev=state.worldEditRevision??0;if(old?.raw===hit&&old.rev===rev)hit=old.hit;else{const point=volumeBrushPointerTarget(world,hit.point),snapped=point?{...hit,point}:null;state.levelSurfaceHit={raw:hit,rev,hit:snapped};hit=snapped;}if(!hit)return null;}
  const restore=!state.levelCave&&(state.levelHeld?state.levelRestore:Boolean(scene.keys.SHIFT?scene.keys.SHIFT.isDown:pointer?.event?.shiftKey)),cell=canonicalVolumeCell(hit.point),reference=state.levelReference,radius=state.levelRadius??48,targetRadius=state.levelCave?vlength(hit.point)+12:restore?planetSurfaceRadius(world,hit.point):reference?.targetRadius??vlength(hit.point),key=[state.levelCave,restore,cell.x,cell.y,...hit.point.map(v=>Math.round(v/4)),state.worldEditRevision??0,radius,targetRadius].join(':');
  if(state.levelPlanKey!==key){state.levelPlanKey=key;state.levelPlan={cell,center:hit.point,radius,targetRadius,restore,hitPoint:hit.point,hit};}
  return state.levelPlan;
 }
 const currentLevelGuard=(plan,fresh=false)=>{
  if(!plan)return 'no-target';if(plan.restore&&(gameState.stone??0)<1)return 'soil-needed';const key=[state.levelCave,plan.restore,plan.cell.x,plan.cell.y,state.worldEditRevision??0,plan.radius,plan.targetRadius,...actor.position.map(v=>Math.round(v))].join(':');
  if(!fresh&&state.levelGuardCache?.key===key)return state.levelGuardCache.reason;
  let reason=state.levelCave?(plan.hit.reachable===false?'out-of-range':volumeCaveFillGuard(world,plan.hit,actor.position,plan.radius,scene.snapshot?.volumeHaul)):volumeTerraformGuard(world,plan,actor.position,scene.props);
  if(!reason){const origin=vadd(actor.position,vscale(actor.frame.up,16)),direction=vnorm(vsub(plan.hitPoint,origin)),hit=state.levelCave?raycastVolume(world,origin,direction,VOLUME_CAVE_FILL_REACH):volumeBrushAim(world,actor,plan.hitPoint,direction),cell=hit&&canonicalVolumeCell(hit.point);if(!cell||cell.x!==plan.cell.x||cell.y!==plan.cell.y)reason='no-target';}
  state.levelGuardCache={key,reason};return reason;
 };
 state.applyLevel=pointer=>{
  if(!state.levelMode||!state.dispatch)return;const plan=currentLevelPlan(pointer);if(!plan){scene.message('Выбери участок грунта');return;}
  const origin=vadd(actor.position,vscale(actor.frame.up,16)),direction=vnorm(vsub(plan.hitPoint,origin));
  if(state.levelCave){if(currentLevelGuard(plan,true)){scene.message('Выбери доступный пол пещеры');return;}state.levelHeld=true;state.levelPulseAt=scene.time.now+VOLUME_CAVE_FILL_INTERVAL+60;state.dispatch('volume-backfill',{direction,radius:plan.radius});return;}
  state.levelStroke=(state.levelStroke??0)+1;state.levelRestore=plan.restore;state.levelReference={targetRadius:plan.targetRadius,anchor:[...plan.hitPoint]};state.levelPlanKey=null;state.levelHeld=true;state.levelPulseAt=scene.time.now+VOLUME_BRUSH_INTERVAL+60;
  state.dispatch('volume-level',{direction,point:plan.hitPoint,x:plan.cell.x,y:plan.cell.y,stroke:state.levelStroke,radius:state.levelRadius??48,sample:true,restore:state.levelRestore},()=>plan.restore?'Засыпка исходного рельефа':'Высота зафиксирована — веди кисть');
 };
 const finishLevel=()=>{state.levelHeld=false;state.levelRestore=false;state.levelReference=null;state.levelPlanKey=null;};scene.input.on('pointerup',finishLevel);scene.input.on('gameout',finishLevel);window.addEventListener('blur',finishLevel);scene.events.once('shutdown',()=>window.removeEventListener('blur',finishLevel));
 function pulseLevel(time){
  if(!state.levelHeld||!state.levelMode||scene.inBag||time<(state.levelPulseAt??0))return;state.levelPulseAt=time+(state.levelCave?VOLUME_CAVE_FILL_INTERVAL:VOLUME_BRUSH_INTERVAL)+60;
  const plan=currentLevelPlan(scene.input.activePointer),reason=currentLevelGuard(plan,true);if(reason)return;
  const direction=vnorm(vsub(plan.hitPoint,vadd(actor.position,vscale(actor.frame.up,16))));if(state.levelCave){state.dispatch('volume-backfill',{direction,radius:plan.radius});return;}state.dispatch('volume-level',{direction,point:plan.hitPoint,x:plan.cell.x,y:plan.cell.y,stroke:state.levelStroke,radius:plan.radius,sample:false,restore:state.levelRestore},()=>plan.restore?'Засыпка исходного рельефа':'Выравнивание');
 }

 function miningTarget(){
  if(!state.camera)return null;const pointer=scene.input.activePointer;let hit;
  if(scene.pointerInGame){
   if(state.camera.interior)return pickInteriorRock(world,actor,state.camera,pointer);
   if(state.cutaway>.25){
    return pickCaveRock(world,actor,state.camera,pointer,renderer.activeCut,{isVisible:p=>renderer.isSectionVisible(p,state.camera)});
   }else hit=surfaceTrace(pointer);
  }
  if(hit&&vlength(vsub(hit.point,actor.position))<75)return {...hit,fromPointer:true};
  const origin=vadd(actor.position,vscale(actor.frame.up,16)),direction=vnorm(vadd(actor.frame.forward,vscale(actor.frame.up,-.35)));
  hit=raycastVolume(world,origin,direction,68);return hit&&vlength(vsub(hit.point,actor.position))<75?hit:null;
 }
 const updateHeadPreview=(hit,force=false)=>{
  const now=performance.now();if(!force&&now-(state.headPreviewAt??-Infinity)<100)return state.headPreview;
  state.headPreviewAt=now;state.headPreview=volumeHeadPreview(world,actor,scene.snapshot?.volumeHaul,scene.stock.drill,scene.snapshot?.research?.volume,scene.pointerInGame?hit:null);return state.headPreview;
 };
 state.placeHead=()=>{if(state.headPending)return;const preview=updateHeadPreview(miningTarget(),true);if(!preview?.ok){scene.message(headPreviewMessage(preview));return;}state.headPending=state.dispatch?.('volume-haul',{action:'install-head',direction:preview.direction})??null;};
 scene.mine=()=>{if(state.campaignLanding?.active||state.campaignTravelPending||state.campaignTransitView?.active||scene.inBag||scene.building||state.mining||state.levelMode||state.headPlacement||state.orbitalSurvey?.active||state.orbitalSurvey?.amount>0)return;
  const pointer=scene.input.activePointer,target=(state.cutaway<.25?[...state.natural.values()]:[]).filter(p=>p.kind!=='deposit'&&p.view?.visible&&pointer.x>p.view.x-p.halfWidth&&pointer.x<p.view.x+p.halfWidth&&pointer.y>p.top&&pointer.y<p.front&&scene.near(p,65)).sort((a,b)=>b.front-a.front)[0];
  if(target&&state.dispatch){state.dispatch('volume-mine',{targetId:propId(target),direction:vnorm(vsub(anchor(target),actor.position))});return;}
  const hit=miningTarget();if(!hit||hit.reachable===false){scene.message('Наведи на видимую породу в пределах досягаемости');return;}if(state.dispatch){state.dispatch('volume-mine',{direction:hit.direction??vnorm(vsub(hit.point,vadd(actor.position,vscale(actor.frame.up,16))))});return;}state.mining={hit,elapsed:0};};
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
 const outlineCache=new Map();
 // Surface collision outlines are projected from the physical ground and
 // composed below standing models, not over their mid-body or roof. Keep
 // the independent cave digging / terraform targeting overlay unchanged.
 const groundPreview=scene.add.graphics().setDepth(9450).setName('volume-ground-selection');
 scene.events.once('shutdown',()=>groundPreview.destroy());
 function outline(p,color,alpha=1,width=1.5){
  const key=[p.x,p.y,p.w,p.h,state.worldEditRevision??0].join(':');let points=outlineCache.get(key);if(!points){points=volumeGroundFootprint(world,p);outlineCache.set(key,points);if(outlineCache.size>160)outlineCache.delete(outlineCache.keys().next().value);}
  const screen=projectVolumeFootprint(state.camera,points);if(screen.length===4&&screen.every(Boolean)){groundPreview.lineStyle(width,color,alpha).strokePoints(screen,true,true);return screen;}
  return [];
 }
 // Show the physical spherical field only on a generator preview/hover.
 // This is a measurement overlay, not a heavy persistent world effect.
 const powerRingCache=new Map();
 function powerRing(p){if(p.kind!=='machine'&&p.kind!=='battery')return;const key=[p.x,p.y,state.worldEditRevision??0].join(':');let pts=powerRingCache.get(key);
  if(!pts){const at=volumeUnitCenter(world,p,{accurate:true});if(!at)return;const f=planetTangentBasis(at),a=VOLUME_POWER_RADIUS/world.radius;pts=Array.from({length:48},(_,i)=>{const t=i*Math.PI/24,n=vadd(vscale(f.up,Math.cos(a)),vscale(vadd(vscale(f.right,Math.cos(t)),vscale(f.forward,Math.sin(t))),Math.sin(a)));return vscale(n,planetSurfaceRadius(world,n)+2);});if(powerRingCache.size>32)powerRingCache.clear();powerRingCache.set(key,pts);}
  const screen=pts.map(p=>projectPlanetPoint(state.camera,p));if(screen.every(Boolean))scene.cellPreview.lineStyle(1.5,p.kind==='battery'?0x93d4c2:0xf2bd80,.65).strokePoints(screen,true,true);
 }
  function outputOutline(p){if(outputs.includes(p.kind)){const cell=outputCell(p);outline({x:cell.x,y:cell.y,w:CELL,h:CELL},0xe9ba83,.7,1);}}
 scene.drawCellPreview=()=>{
  scene.cellPreview.clear();groundPreview.clear();const hit=state.aim;state.previewFootprint=[];state.suggestedBuildCell=null;state.suggestedBuildFor=null;if(!scene.building)state.buildSiteSearch.reset();
  if(state.headPlacement){drawVolumeHeadPreview(scene.cellPreview,state.camera,actor,updateHeadPreview(hit));return;}
  if(state.levelMode){
   const plan=scene.pointerInGame?currentLevelPlan(scene.input.activePointer):null;if(!plan)return;
   const frame=planetTangentBasis(plan.center),points=Array.from({length:16},(_,i)=>{const a=i*Math.PI/8,point=vadd(plan.center,vadd(vscale(frame.right,Math.cos(a)*plan.radius),vscale(frame.forward,Math.sin(a)*plan.radius)));const target=plan.restore?planetSurfaceRadius(world,point):plan.targetRadius;return projectPlanetPoint(state.camera,vscale(vnorm(point),target+1));});
   if(points.every(Boolean)){const reason=currentLevelGuard(plan),delta=plan.targetRadius-vlength(plan.center),color=reason?0xef8676:delta>3?0x87bce8:delta< -3?0xe9ba83:0x9bdabc;scene.cellPreview.lineStyle(2,color,.95).strokePoints(points,true,true);state.previewFootprint=points;
    if(!reason&&!state.levelCave){const now=performance.now();if(state.levelPreviewKey!==state.levelPlanKey&&now-(state.levelPreviewAt??-Infinity)>80){state.levelPreviewKey=state.levelPlanKey;state.levelPreviewAt=now;state.levelPreview=[];for(let i=0;i<8;i++){const a=i*Math.PI/4,n=vnorm(vadd(plan.center,vadd(vscale(frame.right,Math.cos(a)*plan.radius*.7),vscale(frame.forward,Math.sin(a)*plan.radius*.7)))),r=volumeBrushSurfaceRadius(world,n),target=plan.restore?planetSurfaceRadius(world,n):plan.targetRadius;if(r!==null&&(!plan.restore||target>r))state.levelPreview.push({ground:vscale(n,r),target:vscale(n,target+1),delta:target-r});}}
     const editable=volumeTerraformMask(world,plan,actor.position,scene.props);for(const sample of state.levelPreview??[]){if(Math.abs(sample.delta)<2||!editable(sample.ground))continue;const from=projectPlanetPoint(state.camera,sample.ground),to=projectPlanetPoint(state.camera,sample.target);if(!from||!to)continue;const shade=sample.delta>0?0x8ac8ec:0xf0af6d;scene.cellPreview.lineStyle(1.7,shade,.9).lineBetween(from.x,from.y,to.x,to.y);scene.cellPreview.fillStyle(shade,.85).fillRect(to.x-1.6,to.y-1.6,3.2,3.2);}
    }
   }return;
  }
  if(scene.building&&scene.ghost){
   const cell=scene.pointerInGame?scene.getCell(scene.input.activePointer):null,p=scene.ghost;if(!cell){p.view.setVisible(false);p.portMarker?.setVisible(false);return;}
   const placed={...p,x:cell.x,y:cell.y,volumeGrid:true},q=projectPlanetPoint(state.camera,anchor(placed));if(!q){p.view.setVisible(false);p.portMarker?.setVisible(false);return;}
   const {variant,pitch,roll,yaw,bodyYaw,physical,warp}=artFrame(placed);if(p.kind==='belt')p.inDir=beltInput(placed,scene.units);
   if(p.view.gpuMesh){const dir=p.dir??2,inDir=p.inDir??dir,sig=[variant,p.w,p.h,dir,p.kind==='belt'?inDir:0].join(':');
    if(p.previewSignature!==sig){withYaw(yaw,()=>createBuildingMeshView(scene,p.kind,p.w,p.h,p.view.x,p.view.y,p.artHeight??5,{dir,inDir,bodyDir:dir,variant:variant+'-ghost',pitch,physical,dynamicPitch:true,mechanism:p.kind!=='belt'},p.view));p.previewSignature=sig;p.previewDir=dir;p.previewInDir=inDir;}
    updateBuildingMeshView(p.view,yaw,scene.time.now,pitch,p.view.gpuMesh.mechanism?mechanismState(p,scene.time.now,true):null,physical);p.viewYaw=bodyYaw;p.chartArtYaw=yaw;p.volumeArtPitch=pitch;p.view.setRotation(roll);if(p.kind==='belt')setVolumeBeltWarp(p.view,warp??null);
   }else if(p.viewYaw!==propArtAngle(p,true)){withYaw(propArtAngle(p,true),()=>createProp(scene,p,false,p.view));}
   p.ghostScale??={x:p.view.scaleX,y:p.view.scaleY};const f=q.scale*(p.view.gpuMesh&&!p.view.gpuMesh.physical?volumeChartScale(world,placed):1),reason=scene.placementError(cell);p.view.setVisible(true).setPosition(q.x,q.y).setScale(p.ghostScale.x*f,p.ghostScale.y*f).setDepth(19000);p.view.setAlpha(reason?.4:.85);
   state.previewFootprint=outline(placed,reason?0xef8676:0x9bdabc,.9,2);outputOutline(placed);powerRing(placed);drawPhysicalPort(p,placed,.9);
   if(reason===UNEVEN_VOLUME_SITE){const key=[p.kind,p.w,p.h,p.dir,cell.x,cell.y,state.worldEditRevision??0,...actor.position.map(v=>Math.floor(v/16))].join(':');const suggested=state.buildSiteSearch.update({key,cell,kind:p.kind,w:p.w,h:p.h},c=>scene.placementError(c));if(suggested){state.suggestedBuildCell=suggested;state.suggestedBuildFor=cell;outline({...placed,...suggested},0x83d8df,.85,1.5);}}
   else state.buildSiteSearch.reset();
  }else if(scene.pointerInGame&&state.hoverUnit?.view?.visible){const p=state.hoverUnit;state.previewFootprint=outline(p,0xf1ba87,.9);outputOutline(p);powerRing(p);}
  else if(scene.pointerInGame&&hit?.fromPointer){
   if(state.cutaway<.25){const cell=canonicalVolumeCell(hit.point);state.previewFootprint=outline({...cell,w:CELL,h:CELL},0xd7d1aa,.8);}
   else{
    // A cave is a true volume: the mining cursor outlines a short patch on
    // the actual struck rock face, not an imaginary surface atlas cell.
    const n=vnorm(hit.normal),axis=Math.abs(n[2])>.94?[1,0,0]:[0,0,1],right=vnorm(vsub(axis,vscale(n,vdot(axis,n)))),up=vnorm([n[1]*right[2]-n[2]*right[1],n[2]*right[0]-n[0]*right[2],n[0]*right[1]-n[1]*right[0]]);
    const dig=manualVolumeDigPlan(world,hit),half=dig.faceRadius/Math.SQRT2;
    const corners=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>projectPlanetPoint(state.camera,vadd(vadd(hit.point,vscale(n,1.3)),vadd(vscale(right,half*x),vscale(up,half*y)))));
    if(corners.every(Boolean)){scene.cellPreview.lineStyle(2,hit.reachable===false?0xc8756d:0xf0d49b,.95).strokePoints(corners,true,true);state.previewFootprint=corners;}
   }
  }
 };
 state.update=(time,delta)=>{
  const profile=state.frameProfile;let stageAt=profile?performance.now():0;const mark=profile?(name)=>{const now=performance.now(),a=profile[name]??=[];a.push(now-stageAt);if(a.length>2000)a.shift();stageAt=now;}:null;
  const dt=Math.min(delta,50),keys=scene.keys,touch=volumeTouchAxes(state.touchMove??{x:0,y:0});let x=scene.inBag||state.menuOpen?0:(Number(keys.D.isDown||keys.RIGHT.isDown)-Number(keys.A.isDown||keys.LEFT.isDown)||touch.x),y=scene.inBag||state.menuOpen?0:(Number(keys.W.isDown||keys.UP.isDown)-Number(keys.S.isDown||keys.DOWN.isDown)||-touch.y);if(state.campaignLanding?.active||state.campaignTravelPending||state.campaignTransitView?.active){x=0;y=0;state.jumpPending=false;}else if(state.orbitalSurvey?.active||state.orbitalSurvey?.amount>0){if(x||y||keys.F.isDown||keys.SPACE?.isDown)state.endOrbitalSurvey?.();x=0;y=0;state.jumpPending=false;}const moving=Math.hypot(x,y)>0;
  state.movementYaw=volumeMovementHeading(state,x,y,dt);state.missionManualMovement=moving;state.currentManualAction=Boolean(keys.F.isDown||keys.SPACE?.isDown||state.levelHeld||state.mining||time-(state.shotAt??-Infinity)<180);
  // Canonical radial actor, not a 2D map boundary or teleport.
  const priorActor=[...actor.position];const traveled=state.sessionStep?state.sessionStep(dt,x,y):stepVolumePlayer(world,actor,{x,y,yaw:state.movementYaw},dt);scene.walking=state.sessionStep?Boolean(state.renderMoving):moving&&traveled>.1;scene.health=actor.health;
  const movementDelta=vsub(actor.position,priorActor);if(vlength(movementDelta)>.05&&moving)state.moveFacingWorld=vnorm(movementDelta);const p=radialToVolumeGrid(actor.position);scene.position=p;mark?.('movement');state.syncNature();mark?.('natureSync');
  if(moving){state.mining=null;}
  else if(state.mining){
   state.mining.elapsed+=dt;
   if(state.mining.elapsed>=gearMiningTime(scene.gear,1100)){
    const h=state.mining.hit,plan=manualVolumeDigPlan(world,h),r=excavateVolume(world,plan.center,plan.radius,{player:actor.position});state.mining=null;
    if(!r.error){const samples=r.samples??[],selected=samples.length?Array.from({length:Math.min(8,samples.length)},(_,i)=>samples[Math.floor(i*samples.length/Math.min(8,samples.length))]):[],samplePoints=selected.map(p=>p.point),sampleMaterials=selected.map(p=>p.material);state.serverMiningImpact={at:time,point:h.point,normal:h.normal,material:h.material,faceRadius:plan.faceRadius,samplePoints,sampleMaterials};for(const [k,n] of Object.entries(r.reward))gameState[k]=(gameState[k]??0)+n;state.worldEditRevision=(state.worldEditRevision??0)+1;renderer.excavated(r.dirty);if(volumeDepth(world,h.point)<76)state.invalidateNatureGeometry(r.dirty);state.anchors.invalidate(r.dirty);scene.message(Object.entries(r.reward).map(([k,n])=>'+'+n+' '+MATERIALS[k].short).join(' · ')||'Порода снята');scene.saveProgress?.();}
    else scene.message(r.error==='core-heat'?'Горячая зона ядра — порода недоступна':r.error==='out-of-range'?'Подойди ближе':'Здесь уже пусто');
    if(keys.F.isDown)scene.mine();
   }
  }
  if(scene.openUnit&&!scene.near(scene.openUnit,110))scene.toggleBag(false);
  state.frameDepth=volumeDepth(world,actor.position);const surface=state.frameDepth<30;
  // Same actual factory, power, recipes, buffers, research and inventory as
  // the existing scene. Far away, the original district keeps simulating.
  if(!state.sessionStep){scene.advanceBase(time,delta,!surface);actor.health=scene.health;}
  mark?.('simulation');updateCamera(dt,delta);mark?.('camera');renderer.update(actor.position,state.camera);mark?.('terrainUpdate');
  if((state.camera.orbitBlend??0)>=.85){renderer.render(state.camera,actor.position);state.aim=null;state.hoverUnit=null;if(time-state.lastUI>200){state.lastUI=time;scene.updateStatus();}return;}
  const caveLights=state.drawCaveDecor?.()??[];mark?.('caveDecor');
  const lights=state.collectVolumeLights?.(time,caveLights)??caveLights;const night=1-volumeStarIllumination(actor.position,state.camera.starDirection).day;if(surface&&night>.04&&graphicsSettings.enabled('lights')&&lights.length<8){lights.push({position:vadd(actor.position,vscale(actor.frame.up,28)),strength:night*.85,color:[.19,.172,.12],radius:82});}mark?.('lightCollect');state.streamNature();mark?.('natureStream');
  state.starExposure.begin(actor.position,state.camera.starDirection,state.worldEditRevision??0,volumeStarShadowStrength(state.camera,state.frameDepth,actor.position),dt);state.caveExposure.begin(state.camera.headlamp,state.worldEditRevision??0,dt);scene.player.volumeStarTint=volumeStarTint(state.renderPosition??actor.position,state.camera.starDirection,volumeLocalStarCut(world,state.renderPosition??actor.position),state.starExposure.sample(scene.player,state.renderPosition??actor.position,16),state.surfaceLightField);if(surface&&night>.04&&graphicsSettings.enabled('lights'))scene.player.volumeStarTint=scene.player.volumeStarTint.map((v,i)=>Math.max(v,[.71,.76,.84][i]*night));if(state.camera.headlamp?.active)scene.player.volumeStarTint=scene.player.volumeStarTint.map((v,i)=>Math.max(v,[.97,.95,.93][i]));scene.player.volumeStarAir=state.camera.starAir;prepareVolumeHumanPose(scene.player,0);const avatar=state.avatarProjection=projectVolumeHumanPose(state.camera,state.renderPosition??actor.position,true);if(avatar){scene.facing=projectPlanetFacing(state.camera,state.renderPosition??actor.position,actor.facingWorld??actor.frame.forward);const shotAge=time-(state.shotAt??-Infinity);placeActor(scene.player,{x:avatar.x,y:avatar.y},scene.facing,false,{equipment:state.mining||state.serverMining?'drill':scene.equipped?'carbine':null,gear:scene.gear,moving:scene.walking,gait:state.renderGait,walkPhase:state.renderWalkPhase,moveFacing:state.moveFacingWorld?projectPlanetFacing(state.camera,state.renderPosition??actor.position,state.moveFacingWorld):scene.facing,mining:state.mining?state.mining.elapsed/1100:(state.serverMining??0)/1100,time,occlusion:true,aiming:shotAge>=0&&shotAge<VOLUME_PLAYER_AIM_HOLD,recoil:Math.max(0,1-shotAge/180)});scene.player.volumeLocalPlayer=true;finishVolumeHumanPose(scene.player,state,state.renderPosition??actor.position,avatar,volumeRenderDepth(state.camera,avatar,.01));}else hideVolumeHumanPose(scene.player);
  mark?.('exposure');state.directBeltFrame=state.beltBatch?.choose(scene.units)??false;state.frameNow=performance.now();beginVolumeBeltPoseFrame(state.beltPoseCache);state.beltBatch?.begin(time);state.rigidBatch?.begin();for(const p of scene.units)positionProp(p,dt,time);for(const p of state.natureViews){positionProp(p,dt,time);if(p.view?.visible)p.volumeLastVisible=performance.now();else if(performance.now()-(p.volumeLastVisible??0)>2500&&!naturePrepareVisible(p)){p.view?.destroy();p.crystalLight?.destroy();state.natureViews.delete(p);state.pendingNature.push(p);state.natureQueueSortDirty=true;state.natureQueueDrained=false;}}state.drawVolumeShadows?.(time);
  mark?.('props');for(const e of scene.enemies??[]){const point=volumeUnitCenter(world,{x:e.x,y:e.y,w:0,h:0,volumeGrid:true}),q=projectPlanetPoint(state.camera,point);if(e.view?.scene)e.view.setVisible(surface&&Boolean(q)).setPosition(q?.x??0,q?.y??0).setDepth(10000+state.camera.far-(q?.z??0));}
  state.drawPeers?.(time);state.drawCombat?.(time,dt);state.drawCaveNavigation?.(time);state.drawWaterLead?.(time);state.drawAtmosphere?.(time);state.drawVolumeLights?.(time);mark?.('effects');renderer.render(state.camera,actor.position,lights,state.caveBillboards??[],state.surfaceLightField??null,[...(state.collectVolumeOre?.()??[]),...(state.collectVolumeHaul?.()??[]),...(state.collectRiftHardware?.()??[])],state.updateVolumeParticles?.(time,delta)??null,state.collectRiftWater?.()??[],volumeStarShadowNeeded(state.camera,state.frameDepth,actor.position)?starCasters(time,actor.position,scene.units,state.natural.values(),anchor,artAxes,state.worldEditRevision??0):null);
  mark?.('terrainRender');scene.effects?.setVisible(false);
  if(scene.building||state.levelMode||state.orbitalSurvey?.amount>0){state.aim=null;state.hoverUnit=null;}
  else if(time-(state.lastAimAt??-Infinity)>60||state.lastAimPointerX!==scene.input.activePointer.x||state.lastAimPointerY!==scene.input.activePointer.y){state.lastAimAt=time;state.lastAimPointerX=scene.input.activePointer.x;state.lastAimPointerY=scene.input.activePointer.y;state.aim=miningTarget();state.hoverUnit=scene.pointerInGame&&state.cutaway<.25?scene.targetUnit(false):null;}
  if(state.levelMode&&time-(state.levelZoneAt??-Infinity)>150){state.levelZoneAt=time;if(state.levelCave===volumeSurfaceBrushActor(world,actor.position))state.toggleLevel(false);}if(state.levelMode)pulseLevel(time);scene.drawCellPreview();mark?.('aim');
  if(time-state.lastUI>200){state.lastUI=time;scene.updateStatus();const modeLabel=document.getElementById('terminal-mode');if(modeLabel){modeLabel.textContent=state.headPlacement?'ГОЛОВКА':state.levelMode?(state.levelCave?'ЗАСЫПКА':'ТЕРРАФОРМ'):scene.building?'СТРОИТЕЛЬСТВО':state.frameDepth>25?'ЭКСПЕДИЦИЯ':scene.equipped?'КАРАБИН':'ПОЛЕВОЙ РЕЖИМ';modeLabel.dataset.mode=state.headPlacement?'build':state.levelMode?'terraform':scene.building?'build':state.frameDepth>25?'cave':'surface';}if(state.headPlacement)document.getElementById('hint').textContent=state.headPending?'Проверка крепления…':headPreviewMessage(state.headPreview)+' · ПКМ/Esc — отмена';else if(state.mining)document.getElementById('hint').textContent='Выработка породы · '+Math.round(state.mining.elapsed/gearMiningTime(scene.gear,1100)*100)+'%';else if(state.levelMode&&state.levelCave)document.getElementById('hint').textContent='ЛКМ — засыпка пола камнем · Кисть '+(state.levelRadius??36)+' · камень '+(gameState.stone??0)+' · колесо — размер · Y/Esc';else if(state.levelMode)document.getElementById('hint').textContent=((state.levelHeld?state.levelRestore:keys.SHIFT?.isDown)?'Засыпка до исходного рельефа · ':state.levelHeld?'Опорная высота '+Math.round(state.levelReference?.targetRadius-world.radius)+' · ':'ЛКМ — выравнивание · Shift+ЛКМ — восстановить рельеф · ')+'Кисть '+(state.levelRadius??48)+' · грунт (камень) '+(gameState.stone??0)+' · голубой — засыпка, янтарный — срез · колесо — размер · Y/Esc';else if(scene.building){const cell=scene.getCell(scene.input.activePointer),error=scene.placementError(cell);let hint='ЛКМ — поставить · R — повернуть';if(!error&&cell&&scene.ghost?.kind==='furnace'){const r=volumeFurnaceClearance(scene.units,{...scene.ghost,...cell,volumeGrid:true});hint='Теплоотвод '+Math.round(r.relative*100)+'% · '+(r.relative<.7?'Оставь проход вдоль корпуса · ':'')+hint;}else if(!error&&cell&&scene.ghost?.kind==='cooler'){const r=volumeCoolerPreview(scene.units,{...scene.ghost,...cell,volumeGrid:true});hint=(r.available?'Свободная плавильня · просвет '+Math.round(r.open*100)+'%':r.adjacent?'Плавильня уже подключена':'Нет плавильни у края')+' · '+hint;}const suggested=state.suggestedBuildFor,sameSuggestion=cell&&suggested&&suggested.x===cell.x&&suggested.y===cell.y&&state.suggestedBuildCell;document.getElementById('hint').textContent=error===UNEVEN_VOLUME_SITE?error+' · Y — выровнять'+(sameSuggestion?' · голубой контур — подходящая площадка':''):error||hint;}else document.getElementById('hint').textContent=state.combatWarning??(state.aim?(state.aim.reachable===false?'Порода вне досягаемости: ':'F — копать ')+(MATERIALS[state.aim.material]?.short??'порода'):'WASD — ходьба · Space — прыжок · Q/E, СКМ — камера · F — копать · M — карта · R — поворот');}
  mark?.('ui');
 };
 state.serialize=()=>({volumeWorld:serializePlanetVolume(world),volumePlayer:serializeVolumePlayer(actor)});
 updateCamera();renderer.render(state.camera,actor.position);scene.updateStatus();
 createVolumeSurfaceDepthPass(scene,state);state.beltBatch=createVolumeBeltBatch(scene,state);state.rigidBatch=createVolumeRigidBatch(scene,state);attachVolumeOreStream(scene,state);attachVolumeHaulVisual(scene,state);attachVolumeRiftVisual(scene,state);attachVolumeCombatVisual(scene,state);attachVolumeCaveDecor(scene,state);attachVolumeCaveNavigation(scene,state);attachVolumeWaterNavigation(scene,state);attachVolumeAtmosphere(scene,state,applyVolumeImageFog);attachVolumeLighting(scene,state,anchor);attachVolumeShadows(scene,state,anchor);attachVolumeParticles(scene,state);if(volumeSessionRequested())attachVolumeSession(scene,state);
 return state;
}
