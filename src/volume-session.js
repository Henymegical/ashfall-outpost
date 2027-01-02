import {attachOrbitalStation,attachOrbitalLanding} from './volume-orbital-station.js';
import {createVolumeHumanPoseView,prepareVolumeHumanPose,finishVolumeHumanPose,hideVolumeHumanPose} from './volume-player-visual.js';
import {projectVolumeHumanPose} from './volume-human-projection.js';
import {createDiscreteKeyGate} from './discrete-key-input.js';
import {volumeEcologyDetails} from './volume-ecology-status.js';
import {volumeStarTint,volumeLocalStarCut} from './volume-star-visual.js';
import {campaignSaveStorage,loadLocalCampaignSave,commitCampaignTransit,commitOrbitalAction,getVolumeCampaign,resetCampaignWorld} from './volume-campaign-storage.js';
import {campaignRiftSeed,CAMPAIGN_CARGO_LIMIT,campaignCargoCapacity,campaignNeedsStarter,ORBITAL_STARTER_COST} from '../shared/simulation/volume-campaign.js';
import {createMatch,addPlayer} from '../shared/simulation/match.js';
import {serializeVolumeMatch} from '../shared/simulation/volume-match.js';
import {RIFT_PROFILE} from '../shared/simulation/volume-rift-facility.js';
import {volumeDistanceToFootprint} from '../shared/simulation/volume-grid.js';
import {resourceKeys,resources} from '../shared/simulation/inventory.js';
import {volumeTestRequested,volumeSaveKey,volumeTestURL,seedVolumeTestCopy} from './volume-test-access.js';
import {volumeFogAt} from './volume-distance-fog.js';
import {createVolumeSaveLifecycle} from './volume-save-lifecycle.js';
import {createVolumeUnitMatcher,removeVolumeUnitProps} from './volume-unit-matcher.js';
import {volumeIndustryHoldPlan} from '../shared/simulation/volume-industry-hold.js';
import {volumePowerSummary} from '../shared/simulation/volume-power.js';
import {volumeProgrammeStages} from '../shared/simulation/volume-programme.js';
import {outpostEndpoint} from '../shared/protocol/endpoint.js';
import {invalidateVolumeSurfaceCache} from '../shared/simulation/volume-surface.js';
import {devCameraMovementYaw} from './volume-dev-camera.js';
import {volumeEntranceCutaway} from './volume-camera-follow.js';
import {VOLUME_PLAYER_AIM_HOLD} from '../shared/simulation/volume-combat.js';
import {volumeRenderDepth} from './volume-occlusion.js';
import {createVolumeMotion,volumeMotionRebase,volumeMotionTick,renderVolumeMotion} from './volume-motion.js';
import {createVolumePlayer,stepVolumePlayer} from '../shared/simulation/planet-volume-player.js';
import {planetTangentBasis,projectPlanetFacing} from '../shared/simulation/planet-camera.js';
import {applyVolumeEdits,volumeDepth,vlength,vsub,vscale,vadd,vnorm} from '../shared/simulation/planet-volume.js';
import {STEP_MS} from '../shared/simulation/match.js';
import {gameState} from './world.js';
import {unit,rotateBody,rotateOutput,outputs} from './factory.js';
import {paintEquipment,placeActor} from './primitives.js';
import {projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {invalidatePropIndex} from '../shared/simulation/prop-index.js';
import {createGear} from '../shared/simulation/expedition-gear.js';

const ERRORS={'pump-running':'Сначала останови насос','reserve-too-full':'Резерв слишком полон для целой ячейки','cell-required':'Нужна электрохимическая ячейка в рюкзаке','gallery-flooded':'Перекачай воду обратно в архив, чтобы нижняя галерея стала доступна','archive-flooded':'Перекачай воду, чтобы архив стал доступен','water-unsafe':'Слишком глубоко для безопасного обследования','already-surveyed':'Данные уже зафиксированы','survey-incomplete':'Сначала обследуй архив и верхнюю галерею','repair-required':'Восстанови ядро до 100 и площадку до 80 HP','raid-active':'Дождись окончания атаки','cooling-unavailable':'Подключи действующий водяной контур','no-ore':'Для ручного ремонта нужны 2 реголита или 6 камней','full':'Объект уже исправен','assembly-in-progress':'Готовые секции нельзя разобрать; текущий этап можно отменить','already-working':'Этап уже выполняется','assembly-complete':'Все секции уже собраны','haul-retarget-unavailable':'Сначала подтверди автоматическую доставку 8 единиц, включая 2 гематита','haul-retarget-busy':'Сними пустую головку и дождись пустой капсулы наверху','head-unavailable':'Сначала доставь 8 единиц сырья; нужен свободный бур','mount-on-sidewall':'Головка устанавливается на боковую стену','no-reachable-mineral-face':'Нужна доступная породная грань','no-stable-foundation':'Нужен устойчивый пол под опорами','invalid-head-placement':'Установи головку на нижней площадке','haul-unavailable':'Сначала заверши первую шахту; доступна одна линия','haul-busy':'Капсула занята или ты не у площадки','haul-owner':'Кабель прокладывает другой участник','haul-station-missing':'Восстанови верхнюю лебёдку на прежней площадке','shaft-head-distance':'Нужна лебёдка рядом с оголовком ствола, не над отверстием','haul-blocked':'Кабель упёрся в породу. Смотай или измени маршрут','invalid-landing':'Закрепи кабель на глубине от 70 до 650 м','line-too-long':'Длина кабеля ограничена','rock-in-cable-path':'Кабель упёрся в породу','wrong-zone':'Действие здесь недоступно','no-target':'Нет цели','out-of-range':'Подойди ближе','too-far':'Слишком далеко','uneven-ground':'Нужна ровная площадка','materials':'Не хватает материалов','no-power':'Нужно настоящее питание ядра','research-incomplete':'Сначала подтверди соответствующее полевое испытание','gear-complete':'Этот полевой модуль уже установлен','occupied':'Место занято','no-stock':'Нет в рюкзаке','core-heat':'Слишком горячо','unavailable':'Система ещё недоступна','already-level':'Площадка уже ровная','protected-mouth':'Природный вход нельзя срезать','player-blocking':'Отойди от площадки','cooldown':'Инструмент восстанавливается','soil-needed':'Для засыпки нужен камень','cave-floor-required':'Выбери пол пещеры, а не стену или потолок','sample-height':'Выбери новую опорную высоту','height-range':'Слишком большой перепад высоты'};
export const volumeSessionRequested=()=>true;
export function attachVolumeSession(scene,state){
 const params=new URLSearchParams(location.search),solo=!params.has('coop'),local=solo||params.get('coop')==='local',testAccess=volumeTestRequested(location.search),world=state.world,actor=state.actor,peerViews=new Map(),commands=new Map();
 let sequence=0,action=0,initialized=false,epoch=-1,accumulator=0,pending=[],offset=[0,0,0],ended=false,connected=false,restartPending=false,session=null,latest=null,motion=createVolumeMotion(actor.position);
 const restartButton=document.getElementById('restart'),resultPanel=document.getElementById('game-result');
 const panel=document.getElementById('coop-panel'),status=document.getElementById('coop-status'),invite=document.getElementById('coop-invite'),inviteRow=document.getElementById('coop-invite-row');
 panel.hidden=solo;if(testAccess){const badge=document.createElement('span');badge.className='panel';badge.id='volume-test-badge';badge.textContent='ИСПЫТАНИЯ · КОПИЯ';badge.title='Тестовые модули разблокированы; обычное сохранение не изменяется';document.querySelector('#right').prepend(badge);scene.events.once('shutdown',()=>badge.remove());}panel.querySelector('.mode-link').href='/?seed='+scene.seed;
 let sessionStatus='connecting',panelToggle=null,reauthLink=null,rejoinLink=null,coopCave=false,coopNotebook=false,inviteReady=false;
 const setCoopPanel=open=>{panel.hidden=solo||!open;panelToggle?.setAttribute('aria-expanded',String(!panel.hidden));};
 if(!solo){
  const entry=document.querySelector('.coop-entry'),wasHidden=entry.hidden;entry.hidden=true;
  panelToggle=document.createElement('button');panelToggle.id='coop-panel-toggle';panelToggle.type='button';panelToggle.textContent='Кооп';panelToggle.setAttribute('aria-controls','coop-panel');entry.after(panelToggle);
  reauthLink=document.createElement('a');reauthLink.id='coop-reauth';reauthLink.className='mode-link';reauthLink.textContent='Войти заново в другой вкладке';reauthLink.href='/login?next=%2Freconnect-auth';reauthLink.target='_blank';reauthLink.rel='noopener noreferrer';reauthLink.hidden=true;panel.append(reauthLink);
  rejoinLink=document.createElement('a');rejoinLink.id='coop-rejoin';rejoinLink.className='mode-link';rejoinLink.textContent='Новая посадка в комнату';rejoinLink.hidden=true;panel.append(rejoinLink);
  panelToggle.onclick=()=>{setCoopPanel(panel.hidden);panelToggle.blur();};setCoopPanel(true);
  const outside=e=>{if(sessionStatus==='connected'&&!panel.hidden&&!panel.contains(e.target)&&e.target!==panelToggle)setCoopPanel(false);};document.addEventListener('pointerdown',outside);
  const panelTimer=scene.time.addEvent({delay:200,loop:true,callback:()=>{const cave=(state.frameDepth??0)>22&&(state.camera?.cutaway??state.cutaway??0)>.3,notebook=Boolean(state.caveNotebookVisible);if((cave&&!coopCave||notebook&&!coopNotebook)&&sessionStatus==='connected')setCoopPanel(false);coopCave=cave;coopNotebook=notebook;}});
  scene.events.once('shutdown',()=>{panelTimer.remove();document.removeEventListener('pointerdown',outside);panelToggle.remove();reauthLink.remove();rejoinLink.remove();entry.hidden=wasHidden;});
 }
 const setStatus=value=>{
  if(ended)return;const previous=sessionStatus;sessionStatus=value;connected=value==='connected';
  status.textContent=value==='connected'?(local?'Локальная сессия · планета':'Кооператив · планета'):value==='reconnecting'?'Переподключение…':value==='reauth-required'?'Доступ истёк · требуется повторный вход':value==='closed'?'Соединение закрыто · место могло истечь':'Подключение…';
  if(panelToggle){panelToggle.textContent=value==='connected'?'Кооп':'Кооп !';panelToggle.dataset.sessionStatus=value;reauthLink.hidden=value!=='reauth-required';rejoinLink.hidden=value!=='closed'||!inviteReady;
   if(previous!==value&&(value==='reauth-required'||value==='closed'))setCoopPanel(true);
   else if(previous!==value&&value==='connected'&&coopCave)setCoopPanel(false);
  }
  if(!connected){pending=[];accumulator=0;restartPending=false;state.headPending=null;if(previous==='connected')commands.clear();}
  restartButton.disabled=!solo&&(!connected||restartPending);
 };
 const feedback=message=>{if(scene.inBag)document.getElementById('modal-feedback').textContent=message;else scene.message(message);};
 state.dispatch=(type,fields={},label)=>{if(state.campaignLanding?.active||state.campaignTravelPending||state.campaignTransitView?.active||state.menuOpen||scene.phase==='lost'||scene.phase==='won'||state.orbitalSurvey?.active||state.orbitalSurvey?.amount>0)return;if(!connected||!session){feedback(sessionStatus==='reauth-required'?'Сначала восстанови доступ к кооперативу':'Подключение к миру…');return;}const id=++action;commands.set(id,{type,label,action:fields.action});session.send({type,id,...fields});return id;};
 state.setMenuPause=value=>{if(state.campaignLanding?.active||state.campaignTravelPending||state.campaignTransitView?.active)return;if(solo){pending=[];accumulator=0;session?.setPaused?.(value);if(value)scene.saveProgressAsync?.();}else if(value&&connected&&session){session.send({type:'volume-mine-cancel',id:++action});}};
 function acceptEpoch(next){
  if(!Number.isSafeInteger(next)||next<epoch)return false;
  if(epoch!==-1&&next!==epoch){
   // A room restart reuses the seed and player IDs, but never the old
   // geometry, art instances, pending movement or excavation ledger.
   const dirty=[...world.revisions.keys()];world.edits.clear();world.nodeVersions.clear();world.editSequence=0;world.mined.clear();world.filled.clear();world.editChunks.clear();world.chunks.clear();world.revisions.clear();world.baseNodes.clear();invalidateVolumeSurfaceCache(world);state.resetNatureGeometry?.();state.worldEditRevision=(state.worldEditRevision??0)+1;state.anchors.clear();state.renderer.excavated(dirty,{reset:true});
   initialized=false;pending=[];accumulator=0;commands.clear();restartPending=false;state.jumpPending=false;state.mining=null;state.serverMining=0;state.serverMiningDirection=null;state.serverMiningImpact=null;state.miningImpactSeen=null;state.particleLastImpact=null;state.aim=null;state.hoverUnit=null;state.levelHeld=false;state.levelMode=false;state.levelCave=false;state.headPlacement=false;state.headPending=null;state.headPreview=null;state.shotAt=-Infinity;state.nextShotAt=0;state.programmeAt=-Infinity;state.programmeAnnounced=new Set();
   if(scene.inBag)scene.toggleBag(false);state.closePauseMenu?.();scene.select(false);
   const oldUnits=new Set(scene.units);for(const p of oldUnits){p.view?.destroy();p.marker?.destroy();p.portMarker?.destroy();p.cargoView?.destroy();}removeVolumeUnitProps(scene.props,oldUnits);scene.units=[];state.unitSet=new Set();invalidatePropIndex(scene.props);state.natureDirty=true;
   for(const view of peerViews.values())view.destroy();peerViews.clear();state.resetCombat?.();state.resetCaveNavigation?.();state.resetMissionView?.();
  }
  epoch=next;return true;
 }
 const handlers={
  onStatus:setStatus,
  onResult:r=>{const c=commands.get(r.id);commands.delete(r.id);if(!c)return;if(c.type==='volume-haul'&&c.action==='install-head'&&state.headPending===r.id){state.headPending=null;if(!r.error){state.headPlacement=false;state.headPreview=null;feedback('Головка закреплена на четырёх опорах');}}if(c.type==='restart'&&r.error){restartPending=false;restartButton.disabled=false;}if(r.error)feedback(ERRORS[r.error]??'Действие недоступно');else if(c.type==='build'){if(scene.building!=='belt')scene.select(false);}
   else if(c.label)feedback(c.label(r.moved??true));else if(r.moved)feedback('Перемещено: '+r.moved);},
  onVolumeReset:r=>{if(r.seed!==world.seed){feedback('Номер мира не совпадает. Открой ссылку приглашения целиком.');return;}acceptEpoch(r.epoch);},
  onVolumeChunk:r=>{if(epoch!==-1&&r.epoch!==epoch)return;const nodes=[],dirty=applyVolumeEdits(world,r.edits,nodes);if(dirty.length){state.worldEditRevision=(state.worldEditRevision??0)+1;state.renderer.excavated(dirty);state.invalidateNatureGeometry?.(dirty,nodes);state.anchors.invalidate(dirty);}},
  onSnapshot:s=>{latest=s;if(session)applySnapshot(s);},
 };
 function applySnapshot(s){
  if(s.worldMode!=='volume'||s.volumeSeed!==world.seed||!s.volumeActors[session.playerId]||!acceptEpoch(s.epoch))return;
  const raw=s.volumeActors[session.playerId],prior=[...actor.position],first=!initialized;
  if(first){pending=[];sequence=raw.ack;initialized=true;}
  pending=s.phase==='lost'||s.phase==='won'?[]:pending.filter(p=>p.seq>raw.ack);
  Object.assign(actor,{position:[...raw.position],frame:planetTangentBasis(raw.position,raw.forward),health:raw.health,facingWorld:raw.facingWorld&&((scene.time.now-(state.shotAt??-Infinity))>VOLUME_PLAYER_AIM_HOLD||first)?[...raw.facingWorld]:actor.facingWorld,grounded:raw.grounded,vertical:raw.vertical,heat:raw.heat,jumpCooldown:raw.jumpCooldown,travel:raw.travel});
  if(first){state.renderPosition=[...actor.position];state.cutaway=volumeEntranceCutaway(world,actor.position);state.cutProbe=state.cutaway;state.cutProbeAt=-Infinity;state.natureDirty=true;}
  for(const input of pending)stepVolumePlayer(world,actor,{...(state.riftWaterInput?.(input,actor.position,s.volumeRift)??input),preserveFacing:scene.time.now-(state.shotAt??-Infinity)<VOLUME_PLAYER_AIM_HOLD},STEP_MS);
  const delta=vsub(prior,actor.position);if(first||vlength(delta)>1.5)volumeMotionRebase(motion,actor.position,first);
  scene.snapshot=s;scene.health=raw.health;scene.phase=s.phase;scene.wave=s.wave;scene.online=s.online;scene.powerOverride=s.powerOverride;scene.threatLevel=s.threatLevel;
  if(s.bag)Object.assign(gameState,s.bag,{coreHealth:s.coreHealth});
  if(s.stock)Object.assign(scene.stock,s.stock);
  state.syncNature?.(s.natural);
  scene.research=s.research??scene.research;
  const personal=s.players[session.playerId];if(personal){scene.equipped=personal.equipped;scene.gear=createGear({suit:personal.suitLevel,cutter:personal.cutterLevel});}
  state.serverMining=raw.mining;state.serverMiningDirection=raw.miningDirection??null;state.serverMiningImpact=raw.miningImpact??null;state.syncCombat?.(s);
  resultPanel.hidden=s.phase!=='lost'&&s.phase!=='won';restartButton.disabled=!solo&&(!connected||restartPending)||Boolean(state.restarting);if(s.phase==='lost'){document.getElementById('result-text').textContent='Ядро уничтожено. Создай новую экспедицию.';}
  // Authoritative construction: preserve existing art instances and update
  // their ordinary machine fields, never manufacture client-side inventory.
  // Select the factory render path before constructing thousands of views.
  // Otherwise the first authoritative snapshot allocates a unique FBO for
  // each belt before the regular frame has a chance to enable instancing.
  state.directBeltFrame=state.beltBatch?.choose(Object.values(s.units))??false;
  const previous=createVolumeUnitMatcher(scene.units),next=[];let changed=false;
  for(const [id,data] of Object.entries(s.units)){
   let p=previous.take(id,data);
   if(p){if(p.w!==data.w||p.h!==data.h||p.x!==data.x||p.y!==data.y){changed=true;delete p.volumeApprox;delete p.volumeChartScale;}Object.assign(p,data,{id});}
   else{changed=true;p=Object.assign(unit(data.kind,data.x,data.y,data.dir,data.portLane),data,{id});scene.props.push(p);scene.drawProp(p);}
   p.volumeCargoUpdatedAt=performance.now();next.push(p);if(!p.marker&&p.view?.scene&&!(p.kind==='belt'&&p.view.gpuMesh))paintEquipment(p);
  }
  const removed=new Set(previous.remaining());for(const p of removed){changed=true;if(scene.openUnit===p)scene.toggleBag(false);p.view?.destroy();p.marker?.destroy();p.portMarker?.destroy();p.cargoView?.destroy();}removeVolumeUnitProps(scene.props,removed);
  const sameOrder=scene.units.length===next.length&&scene.units.every((p,i)=>p===next[i]);
  if(!sameOrder){scene.units=next;state.unitSet=new Set(next);}if(changed){invalidatePropIndex(scene.props);state.natureDirty=true;state.rebuildCollision?.();}
  // Check the small field programme on the authoritative snapshot, not
  // on a speculative local craft action. Announce each stage at most once
  // per session, including power toggles or returning from menus.
  if(s.research?.volume&&(first||s.time-(state.programmeAt??-Infinity)>=500)){
   state.programmeAt=s.time;state.programmeAnnounced??=new Set();
   const finished=volumeProgrammeStages(s.research.volume,next,{powerOverride:s.powerOverride}).filter(stage=>stage.done&&!state.programmeAnnounced.has(stage.name));
   for(const stage of finished)state.programmeAnnounced.add(stage.name);
   if(!first&&finished.length){const launched=finished.some(stage=>stage.name==='Первый научный запуск');feedback(launched?'Первая научная экспедиция отправлена! Игра продолжается.':'Полевые испытания: '+finished.map(stage=>stage.name).join(' · ')+' — подтверждены');}
  }
  const power=document.getElementById('power'),budget=volumePowerSummary(next);const energyLabel=(budget.energy/3600).toFixed(2).replace('.',',')+' кВт·ч';power.textContent=s.powerOverride?'● Тест-питание  '+budget.powered+'/'+budget.eligible:(s.online?'● '+Math.round(budget.used)+'/'+budget.capacity+' кВт':'○ Нет питания')+(budget.storageCount?' · '+energyLabel:'');power.title=s.powerOverride?'Тестовый режим без ограничения мощности, накопители не заряжаются':(s.online?'Зарезервировано '+Math.round(budget.used)+' из '+budget.capacity+' кВт · включено '+budget.powered+'/'+budget.eligible:'Нужен активный источник и ядро')+(budget.storageCount?' · генерация '+budget.grid+' кВт · резерв '+budget.reserve+' кВт, '+energyLabel+' · заряд '+Math.round(budget.charge)+' кВт · отдача '+Math.round(budget.discharge)+' кВт':'');
  const ids=new Set(Object.keys(s.volumeActors));
  for(const [id,view] of peerViews)if(!ids.has(id)){view.destroy();peerViews.delete(id);}
  for(const [id,p] of Object.entries(s.volumeActors))if(id!==session.playerId){
   let view=peerViews.get(id);if(!view){view=createVolumeHumanPoseView(scene);peerViews.set(id,view);}view.volumePeer=p;if(!view.volumeRender)view.volumeRender=[...p.position];
  }
 }
 state.sessionStep=(dt,x,y)=>{
  if(state.campaignLanding?.active||state.campaignTravelPending||state.campaignTransitView?.active||!connected||!initialized||scene.phase==='lost'||scene.phase==='won'||solo&&state.menuOpen)return 0;
  accumulator+=dt;let traveled=0;
  while(accumulator>=STEP_MS){accumulator-=STEP_MS;
   const cmd={type:'volume-move',seq:++sequence,x,y,yaw:state.movementYaw??devCameraMovementYaw(state.devCamera,state.yaw),jump:!!state.jumpPending};state.jumpPending=false;session.send(cmd);pending.push(cmd);
   if(pending.length>24)pending.shift();volumeMotionTick(motion,actor.position);traveled+=stepVolumePlayer(world,actor,{...(state.riftWaterInput?.(cmd,actor.position)??cmd),preserveFacing:scene.time.now-(state.shotAt??-Infinity)<VOLUME_PLAYER_AIM_HOLD},STEP_MS);
  }
  const visual=renderVolumeMotion(motion,actor.position,accumulator/STEP_MS,dt,Boolean(x||y));state.renderPosition=visual.position;state.renderGait=visual.gait;state.renderWalkPhase=visual.phase;state.visualSpeed=visual.speed;state.renderMoving=visual.moving;state.motionMetrics??=[];if(x||y){state.motionMetrics.push({dt,travel:visual.travel,gait:visual.gait});if(state.motionMetrics.length>180)state.motionMetrics.shift();}
  return visual.travel;
 };
 state.drawPeers=time=>{
  for(const view of peerViews.values()){
   const p=view.volumePeer;view.volumeRender=vadd(view.volumeRender,vscale(vsub(p.position,view.volumeRender),1-Math.exp(-Math.max(1,Math.min(60,time-(view.volumeTime??time-16)))/65)));view.volumeTime=time;const q=projectVolumeHumanPose(state.camera,view.volumeRender),visible=q&&vlength(vsub(p.position,actor.position))<850&&(volumeDepth(world,view.volumeRender)<40||state.renderer.isSectionVisible(vadd(view.volumeRender,vscale(vnorm(view.volumeRender),12)),state.camera));
   if(!visible){hideVolumeHumanPose(view);continue;}
   view.volumeStarTint=volumeDepth(world,view.volumeRender)>40?(state.caveExposure?.sample(view,view.volumeRender,16)??[1,1,1]):volumeStarTint(view.volumeRender,state.camera.starDirection,volumeLocalStarCut(world,view.volumeRender),state.starExposure?.sample(view,view.volumeRender,16)??1,state.surfaceLightField);view.volumeStarAir=state.camera.starAir;prepareVolumeHumanPose(view,volumeDepth(world,view.volumeRender)>40?0:volumeFogAt(state,view.volumeRender));const facing=p.facingWorld?projectPlanetFacing(state.camera,view.volumeRender,p.facingWorld):{x:p.facing[0],y:p.facing[1]};placeActor(view,{x:q.x,y:q.y},facing,false,{equipment:p.mining?'drill':'carbine',moving:p.moving,moveFacing:facing,mining:p.mining/1100,time});finishVolumeHumanPose(view,state,view.volumeRender,q,volumeRenderDepth(state.camera,q,.02));
  }
 };
 scene.startWave=()=>state.dispatch('start-wave');scene.repair=()=>state.dispatch('repair',{},()=> 'Ремонт выполнен');scene.useFieldMedgel=()=>state.dispatch('medgel-use');
 const power=document.getElementById('power'),powerPanel=document.createElement('section');
 powerPanel.id='volume-power-panel';powerPanel.className='panel volume-power-panel';powerPanel.hidden=true;powerPanel.innerHTML='<header>ЭНЕРГОСЕТЬ <button type="button" aria-label="Закрыть панель">×</button></header><div data-power-hold-status></div><div class="power-hold-actions"><button type="button" data-industry-hold="true">Пауза станков</button><button type="button" data-industry-hold="false">Возобновить</button></div><small data-power-eco-status></small><small>До 480 м от ядра · бур, плавильня и мастерская. Защита, ремонт, охлаждение и транспорт остаются в сети. Шахтную головку останови отдельно.</small><button type="button" data-full-power>Переключить всю сеть</button>';document.body.append(powerPanel);
 const holdButton=powerPanel.querySelector('[data-industry-hold="true"]'),resumeButton=powerPanel.querySelector('[data-industry-hold="false"]'),holdStatus=powerPanel.querySelector('[data-power-hold-status]'),ecoStatus=powerPanel.querySelector('[data-power-eco-status]');
 const refreshPowerPanel=()=>{if(powerPanel.hidden)return;if(scene.inBag||state.menuOpen||scene.phase==='lost'){closePowerPanel();return;}const p=volumeIndustryHoldPlan(scene.units,actor.position,world.radius),near=p.accessible&&volumeDepth(world,actor.position)<30;holdButton.disabled=!near||!p.running.length;resumeButton.disabled=!near||!p.held.length;const text=(near?'Ядро доступно':'Подойди к ядру')+' · станки '+p.running.length+' · на паузе '+p.held.length;if(holdStatus.textContent!==text)holdStatus.textContent=text;const ecology=volumeEcologyDetails(scene.snapshot?.volumeEcology);if(ecoStatus.textContent!==ecology)ecoStatus.textContent=ecology;ecoStatus.hidden=!ecology;};
 const closePowerPanel=()=>{powerPanel.hidden=true;power.setAttribute('aria-expanded','false');};
 power.setAttribute('aria-controls',powerPanel.id);power.setAttribute('aria-expanded','false');power.onclick=()=>{if(!powerPanel.hidden)closePowerPanel();else{powerPanel.hidden=false;power.setAttribute('aria-expanded','true');refreshPowerPanel();}power.blur();};
 powerPanel.querySelector('header button').onclick=closePowerPanel;for(const b of [holdButton,resumeButton])b.onclick=()=>{const hold=b.dataset.industryHold==='true';state.dispatch('industry-hold',{hold},n=>(hold?'Приостановлено станков: ':'Возобновлено станков: ')+n);b.blur();};
 powerPanel.querySelector('[data-full-power]').onclick=()=>{state.dispatch('power-all');closePowerPanel();};
 const onPowerOutside=e=>{if(!powerPanel.hidden&&!powerPanel.contains(e.target)&&e.target!==power)closePowerPanel();};document.addEventListener('pointerdown',onPowerOutside);
 const powerTimer=scene.time.addEvent({delay:200,loop:true,callback:refreshPowerPanel});scene.events.once('shutdown',()=>{powerTimer.remove();document.removeEventListener('pointerdown',onPowerOutside);powerPanel.remove();});

 const acceptKeyUp=createDiscreteKeyGate('keyup');scene.keys.F.on('up',(_,event)=>{if(acceptKeyUp(event))state.dispatch('volume-mine-stop');});
 scene.interact=key=>{
  if(scene.building&&key==='R'&&scene.ghost){const p=rotateBody(scene.ghost);scene.dir=p.dir;scene.portLane=p.portLane;return;}
  if(scene.building&&key==='Z'){const p=scene.ghost;if(p&&outputs.includes(p.kind)){p.volumeGrid=true;rotateOutput(p);scene.dir=p.dir;scene.portLane=p.portLane;scene.updateStatus();}return;}
  const p=scene.openUnit??scene.targetUnit();if(!p?.id)return feedback('Наведи курсор на постройку');
  if(key==='R')state.dispatch('rotate',{unitId:p.id,body:true});else if(key==='Z')state.dispatch('rotate',{unitId:p.id});else if(key==='X')state.dispatch('demolish',{unitId:p.id});else if(key==='C')state.dispatch('transfer',{unitId:p.id,resource:'all',direction:'withdraw',quantity:null});else if(key==='V')state.dispatch('transfer',{unitId:p.id,resource:'ore',direction:'deposit',quantity:1});
 };
 const selection=scene.campaignSelection??{root:scene.seed,seed:scene.seed,active:'origin',serial:null};
 const saveKey=volumeSaveKey(scene.seed,testAccess);
 state.volumeTestAccess=testAccess;
 let raw=null;if(solo)try{const data=loadLocalCampaignSave(localStorage,selection,testAccess);if(data?.version===2&&data.seed===scene.seed)raw=data;}catch{}
 const persistence=createVolumeSaveLifecycle(()=>campaignSaveStorage(localStorage,selection),saveKey,()=>session);
 const save=()=>{if(!solo)return;try{persistence.save();}catch{scene.message('Не удалось записать сохранение');}};
 scene.saveProgress=save;
 scene.saveProgressAsync=async()=>{if(!solo)return false;try{return await persistence.saveAsync();}catch{return false;}};
 state.switchVolumeTest=async()=>{if(!solo||selection.serial!==null)return false;const url=volumeTestURL(location.href,!testAccess);if(!url||!await scene.saveProgressAsync())return false;try{if(!testAccess)seedVolumeTestCopy(localStorage,scene.seed);}catch{return false;}location.href=url;return true;};
 const landingKey='ashfall.volume.landing.'+selection.root;let station=null;const startStation=(campaign,resume=false)=>{persistence.retire();session?.setPaused?.(true);state.campaignTravelPending=false;station.start(campaign,{resume});};
 if(solo&&!testAccess){
  try{const landing=JSON.parse(sessionStorage.getItem(landingKey));sessionStorage.removeItem(landingKey);if(!selection.transit&&landing?.serial===selection.serial&&landing?.active===selection.active)attachOrbitalLanding(scene,state,{destination:selection.active,onFinish:()=>{if(!state.menuOpen)session?.setPaused?.(false);}});}catch{}
  station=attachOrbitalStation(scene,state,{onAction:(serial,action,fields)=>commitOrbitalAction(localStorage,selection.root,serial,action,fields),onArrival:campaign=>{persistence.retire();session?.close();try{sessionStorage.setItem(landingKey,JSON.stringify({serial:campaign.serial,active:campaign.active}));}catch{}location.reload();}});
  const travel=document.createElement('section');travel.id='volume-campaign-travel';travel.className='volume-haul-panel';travel.hidden=true;
  const labels=resourceKeys.filter(k=>k!=='medgel').map(k=>'<option value="'+k+'">'+resources[k]+'</option>').join('');
  travel.innerHTML='<header>ЭКСПЕДИЦИЯ <span data-campaign-destination></span></header><div data-campaign-text></div><div class="haul-actions"><select aria-label="Груз">'+labels+'</select><input aria-label="Количество груза" type="number" min="0" max="'+CAMPAIGN_CARGO_LIMIT+'" value="0" style="width:48px"><button type="button" data-campaign-add>Добавить</button><button type="button" data-campaign-depart>Перелёт</button></div><div class="haul-actions"><small data-campaign-manifest>Груз не выбран</small><button type="button" data-campaign-reset>Очистить</button></div><button type="button" data-orbital-survey>Орбитальный обзор</button>';
  document.getElementById('game')?.append(travel);const select=travel.querySelector('select'),amount=travel.querySelector('input'),depart=travel.querySelector('[data-campaign-depart]'),survey=travel.querySelector('[data-orbital-survey]');survey.onclick=()=>state.beginOrbitalSurvey?.();
  const savedCampaign=getVolumeCampaign(localStorage,selection.root),cargoCapacity=campaignCargoCapacity(savedCampaign),capacity=()=>cargoCapacity,needsStarter=campaignNeedsStarter(savedCampaign);
  const starterAvailable=bag=>!needsStarter||Object.entries(ORBITAL_STARTER_COST).every(([k,n])=>(bag?.[k]??0)>=n);
  const from=selection.active,nearDeparture=()=>{const p=actor.position;if(volumeDepth(world,p)>26)return false;const pad=from==='origin'?scene.units.find(u=>u.kind==='missionyard'&&u.process==='departed'&&u.hp>0):scene.units.find(u=>u.kind==='relay'&&u.hp>0);return Boolean(pad&&volumeDistanceToFootprint(p,pad,world.radius)<=105);};
  const canTravel=()=>Boolean(scene.snapshot&&scene.snapshot.phase!=='wave'&&scene.snapshot.phase!=='lost'&&actor.health>0&&(selection.serial!==null||scene.snapshot.research?.volume?.firstDeparture===1&&scene.units.some(u=>u.kind==='missionyard'&&u.process==='departed')));
  let traveling=false,manifest={};
  const proposed=()=>{const n=Number(amount.value),k=select.value;if(!Number.isSafeInteger(n)||n<0)return null;const cargo={...manifest};if(n)cargo[k]=(cargo[k]??0)+n;return Object.values(cargo).reduce((a,b)=>a+b,0)<=capacity()&&Object.entries(cargo).every(([key,count])=>count<=Math.max(0,(scene.snapshot?.bag?.[key]??0)-(needsStarter?(ORBITAL_STARTER_COST[key]??0):0)))?cargo:null;};
  const showManifest=()=>{const entries=Object.entries(manifest);travel.querySelector('[data-campaign-manifest]').textContent=entries.length?entries.map(([key,n])=>resources[key]+' '+n).join(' · '):'Груз не выбран';};
  travel.querySelector('[data-campaign-add]').onclick=()=>{const cargo=proposed();if(!cargo){feedback('Проверь груз: максимум '+capacity()+' единиц из рюкзака');return;}manifest=cargo;amount.value='0';showManifest();};
  travel.querySelector('[data-campaign-reset]').onclick=()=>{manifest={};amount.value='0';showManifest();};
  const refresh=()=>{const unlocked=canTravel(),near=nearDeparture();travel.hidden=Boolean(state.campaignLanding?.active||state.campaignTransitView?.active)||selection.transit||!unlocked||!near||scene.inBag||state.menuOpen||scene.phase==='lost'||state.orbitalSurvey?.active||state.orbitalSurvey?.amount>0;survey.hidden=from!=='origin';if(travel.hidden)return;travel.querySelector('[data-campaign-destination]').textContent=from==='origin'?'→ РАЗЛОМ':'→ БАЗОВЫЙ МИР';amount.max=capacity();const kit=Object.entries(ORBITAL_STARTER_COST).map(([k,n])=>resources[k]+' '+(scene.snapshot?.bag?.[k]??0)+'/'+n).join(' · ');
   travel.querySelector('[data-campaign-text]').textContent=needsStarter?'Первый полёт: собери и доставь стартовый модуль. '+kit+' · Доп. груз до '+capacity()+' ед.':'Через орбитальный узел · груз до '+capacity()+' ед. Остальное остаётся на этой базе.';depart.textContent=needsStarter?'Собрать модуль и полететь':'Перелёт';depart.disabled=traveling||!starterAvailable(scene.snapshot?.bag);};
  const timer=scene.time.addEvent({delay:250,loop:true,callback:refresh});scene.events.once('shutdown',()=>{timer.remove();travel.remove();});
  depart.onclick=async()=>{if(traveling||selection.transit||state.campaignLanding?.active||state.campaignTransitView?.active||!canTravel()||!nearDeparture()||!session)return;if(!starterAvailable(scene.snapshot?.bag)){feedback('Не хватает компонентов стартового модуля');return;}const cargo=proposed();if(!cargo){feedback('Проверь груз: максимум '+capacity()+' единиц из рюкзака сверх комплекта модуля');return;}traveling=true;depart.disabled=true;state.campaignTravelPending=true;
   session.setPaused?.(true);let committed=false;
   try{const save=await (session.saveAsync?.()??session.save());if(!save)throw Error('Сохранение недоступно');let destination=null;if(selection.serial===null){const seed=campaignRiftSeed(selection.root),next=createMatch(0,seed,{volume:true,raw:{volumeWorld:{profile:RIFT_PROFILE}}});addPlayer(next,'local');destination=serializeVolumeMatch(next);}
    const result=commitCampaignTransit(localStorage,selection,save,destination,cargo);if(result.error)throw Error(result.error==='starter-components'?'Не хватает компонентов стартового модуля':result.error);committed=true;
    startStation(result.campaign);
   }catch(e){if(committed){persistence.retire();session?.setPaused?.(true);location.reload();return;}feedback('Перелёт не выполнен: '+e.message);state.campaignTravelPending=false;traveling=false;depart.disabled=false;session.setPaused?.(false);}
  };
 }

 if(solo){let periodicSavePending=false;scene.time.addEvent({delay:5000,loop:true,callback:()=>{if(periodicSavePending||persistence.retired||!session)return;periodicSavePending=true;scene.saveProgressAsync().then(ok=>{if(!ok&&!persistence.retired)scene.message('Не удалось записать сохранение');}).finally(()=>{periodicSavePending=false;});}});window.addEventListener('pagehide',save);}
 restartButton.onclick=()=>{
  if(state.campaignLanding?.active||state.campaignTravelPending||state.campaignTransitView?.active)return;
  if(scene.phase!=='lost'&&scene.phase!=='won'||restartPending||state.restarting)return;
  if(!solo){if(!connected||!session)return;restartPending=true;restartButton.disabled=true;const id=++action;commands.set(id,{type:'restart'});session.send({type:'restart',id});return;}
  // Retire every writer before deleting this seed. In-flight worker saves
  // and pagehide must not resurrect the defeated save during reload.
  state.restarting=true;try{if(selection.serial!==null){const next=createMatch(0,scene.seed,{volume:true,raw:selection.active==='rift'?{volumeWorld:{profile:RIFT_PROFILE}}:{}});addPlayer(next,'local');if(!resetCampaignWorld(localStorage,selection,serializeVolumeMatch(next)))throw Error('Campaign reset failed');persistence.retire();}else persistence.discard();}catch{state.restarting=false;feedback('Не удалось очистить сохранение этого мира');return;}
  restartButton.disabled=true;window.removeEventListener('pagehide',save);state.resetCaveNavigation?.(true);session?.setPaused?.(true);location.reload();
 };
 scene.events.once('shutdown',()=>{save();ended=true;session?.close();window.removeEventListener('pagehide',save);for(const view of peerViews.values())view.destroy();});
 (async()=>{
  try{
   if(local){
    try{session=await(await import('./volume-local-session.js')).connectVolumeLocalWorker({...handlers,seed:scene.seed,raw,volumeTestAccess:testAccess});}
    catch(e){console.warn('Local worker fallback',e);session=(await import('./session/local-session.js')).connectLocal({...handlers,volume:true,seed:scene.seed,raw,volumeTestAccess:testAccess});}
   }else session=await(await import('./session/colyseus-session.js')).connectColyseus({...handlers,volume:true,seed:scene.seed,roomId:params.get('room'),endpoint:outpostEndpoint(import.meta.env.VITE_OUTPOST_SERVER)});
   if(ended){session.close();return;}
   state.session=session;setStatus('connected');if(latest)applySnapshot(latest);if(solo&&selection.transit){const c=getVolumeCampaign(localStorage,selection.root);if(c?.transit)startStation(c,true);}else if(solo&&(state.menuOpen||state.campaignLanding?.active))session.setPaused?.(true);
   if(session.roomId){const url=new URL(location.href);url.searchParams.set('seed',scene.seed);url.searchParams.set('room',session.roomId);invite.value=url.href;inviteRow.hidden=false;invite.onclick=()=>invite.select();inviteReady=true;if(rejoinLink){rejoinLink.href=url.href;rejoinLink.hidden=sessionStatus!=='closed';}}
  }catch(e){setStatus('closed');status.textContent='Не удалось подключиться: '+e.message;console.warn('Volume session',e);}
 })();
 return state;
}
