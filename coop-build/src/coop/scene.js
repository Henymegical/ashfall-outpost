import {outpostEndpoint} from '../../../shared/protocol/endpoint.js';
import {updateCaveGardenStream} from '../../../src/cave-garden-stream.js';
import {transitionAtmosphere} from '../../../src/transition-atmosphere.js';
import {captureSurfaceApron,attachSurfaceApron} from '../../../src/transition-apron.js';
import {dockKey,activeDockCarrier} from '../../../shared/simulation/surface-transport.js';
import {updateSurfaceCargoVisual,hideSurfaceCargoVisual} from '../../../src/surface-transport-visual.js';
import {worldFrame,physicalPoint,sheetOpen} from '../../../shared/simulation/world-walk.js';
import {initClientRemoteSurface,advanceClientRemoteSurface} from '../../../src/remote-surface-state.js';
import {updateUndergroundSeams,disposeUndergroundSeams,prepareSurfacePassage} from '../../../src/underground-seams-visual.js';
import {annexVisible} from '../../../shared/simulation/cave-annexes.js';
import {initCaveSurvey,updateCaveSurvey,hideCaveSurvey} from '../../../src/cave-survey.js';
import {registerPropIndex} from '../../../shared/simulation/prop-index.js';
import {updateCaveIndustryVisual,hideCaveIndustry} from '../../../src/cave-industry-visual.js';
import {updateCaveHud,hideCaveHud} from '../../../src/cave-hud.js';
import {surveyPassage} from '../../../shared/simulation/passage.js';
import {updateRoof,drawPassageTerrain,createPassageText,updatePassageVisual} from '../../../src/passage.js';
import {updateCaveFreight,hideCaveFreight} from '../../../src/cave-freight.js';
import {initFarPropStream,isFarNatural} from '../../../src/surface-prop-stream.js';
import {describeMaterials} from '../../../shared/simulation/materials.js';
import {prepareCaveExcavation} from '../../../src/cave-excavation-worker-client.js';
import {excavationOpen,excavationDuration,caveMineTarget,caveMiningAim} from '../../../shared/simulation/cave-excavation.js';
import {paintSurfaceHazards} from '../../../src/surface-hazard-visual.js';
import {createGear,gearMiningTime,gearSummary} from '../../../shared/simulation/expedition-gear.js';
import {roomEvents,nearbyRoomEvent,roomEventHint,roomEventFeedback,readTrialSnapshot} from '../../../shared/simulation/cave-events.js';
import {paintRoomEvents,paintTrialPulse} from '../../../src/cave-event-visual.js';
import {paintFieldFinds} from '../../../src/frontier-find-visual.js';
import {baseRadio,defenseTelemetry} from '../../../src/expedition-alert.js';
import {initSurfaceSurvey,updateSurfaceSurvey,hideSurfaceSurvey} from '../../../src/surface-survey.js';
import {chooseCavePassage,sectorTitle,caveStratum,shaftSite} from '../../../shared/simulation/cave-sector.js';
import {paintCaveShaft,paintExpeditionSample,sampleHint,surfaceExpeditionHUD,hideExpeditionHUD} from '../../../src/expedition-visual.js';
import {sampleSite,SAMPLE_RANGE} from '../../../shared/simulation/expedition.js';
import {isRaidEnemy,surfaceLocation,SITE_NAMES,RAID_NAMES} from '../../../shared/simulation/surface-ecology.js';
import {renderSurfaceCreature,drawSurfaceTell} from '../../../src/surface-ecology-visual.js';
import {actorVfx,updateWorldVfx,resetWorldVfx} from '../../../src/world-vfx.js';
import {releaseCaveWallCache,refreshExcavatedWalls} from '../../../src/cave-visual.js';
import {GENERATOR_VERSION} from '../../../shared/simulation/geography.js';
import {worldAim,projectShot} from '../../../shared/simulation/shot.js';
import {bindOrbit,updateOrbit,updateSurfacePropOpacity} from '../../../src/orbit-view.js';
import {caveCreaturePose,creatureImpact} from '../../../src/creature-motion.js';
import {caveCreatureStatus,caveCreatureSpawns,isCaveBoss,caveCreatureProfile} from '../../../shared/simulation/cave-creatures.js';
import {createCaveLair} from '../../../src/cave-lair.js';
import {enableHeightLens,disableHeightLens,cameraRenderZoom} from '../../../src/height-lens.js';
import {SurfaceCameraRig,applyCameraFrame} from '../../../src/surface-camera.js';
import {caveWorldGrade,caveDirection} from '../../../shared/simulation/cave-relief.js';
import {caveCanStand} from '../../../shared/simulation/cave.js';
import {caveActorVisible,updateCaveEnvironment,drawCaveVent,drawCaveAttack,drawCaveSpore,addCaveCreatureDeath,drawCaveCreatureDeaths} from '../../../src/cave-effects.js';
import { updateCaveOcclusion } from '../../../src/cave-visual.js';
import Phaser from 'phaser';
import { MOVE } from '../../../shared/protocol/index.js';
import { INTERACT_RANGE, MINE_DURATION } from '../../../shared/simulation/actions.js';
import { ATTACK_COOLDOWN, carbine, fireCarbine } from '../../../shared/simulation/combat.js';
import { describeCaveShot } from '../../../shared/simulation/cave.js';
import { FACILITY, canMoveInFacility } from '../../../shared/simulation/facility.js';
import { drillOre } from '../../../shared/simulation/factory.js';
import { STEP_MS } from '../../../shared/simulation/match.js';
import { BASE_YAW,unproject,reproject,withYaw,footprint,project } from '../../../shared/simulation/projection.js';
import {activeTerrain,useTerrain,createTerrain,unprojectSurface,projectSurface,surfaceBounds,surfaceGrade,terrainHeight} from '../../../shared/simulation/terrain.js';
import { CORE_HEALTH, canStand, createBag, createProps, HEIGHT, naturalResources, propId, WIDTH } from '../../../shared/simulation/world.js';
import { LocalMotion, SnapshotTimeline, interpolatedEntity, interpolatedSpore } from './net-motion.js';
import { drawFacility, drawFacilityCreature } from '../facility.js';
import { drawBuildGrid, SurfaceView } from '../surface-view.js';
import { createProp, ground, paintEquipment, placeActor } from '../primitives.js';
import { drawRounds } from '../projectiles.js';
import { setupUI } from '../ui.js';
import { baseServiceFeedback, inspectionUIKey } from '../../../src/ui-model.js';
import { bindControls } from './controls.js';
import { Cave, caveMouth, drawCaveMouth, updateCaveMouthLabel } from '../../../src/cave.js';
import { surveyCave } from '../../../shared/simulation/cave-layout.js';
import { surveyCamp, driftingDust } from '../../../src/atmosphere.js';

const el = id => document.getElementById(id);
const statusText = {
  connected: 'Комната подключена',
  reconnecting: 'Восстанавливаем соединение…',
  closed: 'Соединение закрыто',
};
const errors = {
  'out-of-range': 'Подойди ближе',
  'freight-depth':'На этой глубине грузовая линия ещё не проведена',
  'industry-unlinked':'Нужна связанная открытая кабельная линия',
  'industry-limit':'Лимит оборудования на глубине',
  'industry-occupied':'Эта жила уже разрабатывается',
  'industry-carrier-active':'Сначала заберите груз капсулы',
  'freight-busy':'Груз в пути, дождись прибытия',
  'freight-full':'Буфер подъёмника заполнен',
  'unknown-storage': 'Постройка больше недоступна',
  unavailable: 'Нет ресурса или свободного места',
  materials: 'Недостаточно материалов',
  'no-stock': 'Нет постройки в рюкзаке',
  'outside-grid': 'Выбери клетку внутри карты',
  'outside-map': 'За границей карты',
  'too-far': 'Слишком далеко',
  'no-ore': 'Нужна руда',
  occupied: 'Клетка занята',
  'cave-only':'Разворачивается только в пещере',
  'freight-mouth':'Только рядом с входом в пещеру',
  'freight-exists':'Подъёмник уже установлен',
  'freight-clear':'Оставь подход к пещере свободным',
  'uneven-ground':'Нужна ровная площадка',
  'player-blocking': 'На клетке стоит игрок',
  'no-target': 'Подойди к постройке',
  'no-output': 'У постройки нет настраиваемого выхода',
  'active-wave': 'Ядро можно переносить между волнами',
  'wave-unavailable': 'Волна ещё не доступна',
  'find-unavailable':'Находка уже собрана',
  'no-power':'Требуется питание',
  'no-medgel':'Нет биогеля',
  'cargo-wont-fit':'Сначала освободи место для биогеля или перенеси его на склад',
  'medgel-full':'В рюкзаке уже три инъектора',
  'medgel-cooldown':'Инъектор перезаряжается',
  'not-ready':'Загрузи волокно и дождись готовности',
  'analyzer-required':'Сначала установи анализатор',
  'research-incomplete':'Сначала выполни технологические испытания',
  'route-too-far':'Слишком длинный грузовой маршрут; нужен промежуточный терминал',
  'gear-complete':'Снаряжение уже полностью модернизировано',
  'shaft-locked':'Нужен глубинный анализатор на базе',
  'sample-unavailable': 'Образец уже забран',
  'room-event-used':'Эта находка уже исчерпана',
  'room-event-guarded':'Сначала победи защитников камеры',
  'no-resource': 'Подойди к руде, камню или растению',
  'weapon-stowed': 'H — экипировать карабин',
  'wrong-zone': 'Действие недоступно в комплексе',
  full: 'Постройка уже исправна',
};
const actionMessages = {
  build: 'Постройка установлена',
  repair: 'Постройка отремонтирована',
  demolish: 'Постройка в рюкзаке',
  'start-wave': 'Существа атакуют! Защити ядро',
  scanner: 'Сканирование обновлено',
  'sample-claim': 'Глубинный образец получен. Вернись к выходу!',
  'rocket-module':'Технологическая ступень подтверждена',
  'dock-route':'Маршрут терминала обновлён','dock-recover':'Груз капсулы забран',
  heal:'Здоровье восстановлено',
  'gear-upgrade':'Модернизация установлена',
};

function destroyProp(prop) {
  prop.view.destroy();
  prop.marker?.destroy();
  prop.portMarker?.destroy();
}

// Move graphics every frame, but rasterize pixel-art pose at a bounded cadence.
// Aiming, direction, equipment or damage changes still repaint immediately.
function renderActor(view,foot,facing,hit,options){
  const d=facing??options.direction??{x:0,y:0};
  const pose=[Math.floor(options.time/33),Math.round(d.x*16),Math.round(d.y*16),
    options.moving,options.equipment,options.aiming,options.gear?.suit,options.gear?.cutter,hit,Math.round((options.attack??0)*10),Math.round((options.slope??0)*8),Math.round((options.impact??0)*12)].join(':');
  if(view.lastPose===pose)view.setPosition(foot.x,foot.y).setDepth(10000+foot.y+.01);
  else{view.lastPose=pose;placeActor(view,foot,facing,hit,options);}
}

export class Coop extends SurfaceView {
  constructor() {
    super('Coop');
  }

  create() {
    document.body.classList.add('coop-mode');
    el('coop-panel').hidden = false;
    el('hud').hidden = true;
    this.connectionStatus = 'connecting';
    this.motion = new LocalMotion(true);
    this.timeline = new SnapshotTimeline();
    this.localShots=[];this.ownShotIds=new Map();this.localAim=null;this.lastVisualShot=-Infinity;
    this.lastUIKey = '';
    this.lastInput = '';
    this.commandId = 0;
    this.pending = new Map();
    this.dir = 2;
    this.portLane = 0;
    this.gridPreference = false;
    this.zoom = 1.5;
    this.notice = '';
    this.bag = { ...createBag(), coreHealth: CORE_HEALTH };
    this.keys = bindControls(this);
    bindOrbit(this);
    for(const name of ['W','A','S','D','UP','LEFT','DOWN','RIGHT']){
      this.keys[name].on('down',()=>this.captureMovementInput());
      this.keys[name].on('up',()=>this.captureMovementInput());
    }
    setupUI(this, { bag: this.bag, dispatch: (...args) => this.sendAction(...args) });initSurfaceSurvey(this);initCaveSurvey(this);
    el('power').onclick = () => { this.sendAction('power-all'); el('power').blur(); };
    el('restart').onclick = () => this.sendAction('restart');
    this.blur = () => {
      this.lastInput = '';
      for (const key of Object.values(this.keys)) key.reset();
      if(this.session&&this.canPlay())this.motion.halt(performance.now(),this.movementCollision(),frame=>this.sendMovement(frame));
      if (this.canPlay() && this.zone === 'surface') this.sendAction('mine-stop');
    };
    window.addEventListener('blur', this.blur);
    this.events.once('shutdown', () => {
      this.ended = true;
      window.removeEventListener('blur', this.blur);
      this.session?.close();
      document.body.classList.remove('coop-mode');
      el('coop-panel').hidden = true;
    });
    this.connect();
  }

  async connect() {
    const params = new URLSearchParams(location.search);
    const local = params.get('coop') === 'local';
    const spawnCave=params.get('spawn')==='cave';
    const handlers = {
      onSnapshot: snapshot => {
        if (this.ended) return;
        this.snapshot = snapshot;
        this.snapshotAt = this.time.now;
        this.snapshotReceivedAt=performance.now();
        if (this.session) this.applySnapshot();
      },
      onStatus: status => {
        if (this.ended) return;
        this.connectionStatus = status;
        if (status !== 'connected') {
          this.pending.clear();
          this.timeline.reset();
          if(this.position)this.motion.reset(this.position,performance.now());
        }
        this.lastInput = '';
        el('coop-status').textContent = statusText[status];
        this.updateStatus();
      },
      onResult: result => {
        const action = this.pending.get(result.id);
        this.pending.delete(result.id);
        if(action?.type==='fire'&&result.error){this.localShots=this.localShots.filter(s=>s.commandId!==result.id);if(this.localAim?.id===result.id)this.localAim=null;}
        if (!action || this.ended || result.error === 'cooldown') return;
        if (!result.error && action.type === 'build' && action.fields.kind !== 'belt' && this.building === action.fields.kind) {
          this.select(false);
        }
        const serviceMessage=action.type==='room-event'&&action.label?action.label(result):baseServiceFeedback(action.type,result);
        let message = serviceMessage??errors[result.error]??(result.error ? 'Действие недоступно' : '');
        if (!result.error&&!serviceMessage) {
          if (action.label) message = action.label(result.moved);
          else if (result.moved) message = `Перемещено: ${result.moved}`;
          else message = actionMessages[action.type] ?? '';
        }
        if (message) {
          if (this.inBag) el('modal-feedback').textContent = message;
          else if(this.zone==='cave'&&(/^cave-(?:cable|probe|carrier)-/.test(action.type)))this.industryNotice=message;
          else if(['medgel-use','room-event'].includes(action.type)&&this.zone==='cave'){this.medgelNotice=message;this.medgelNoticeAt=performance.now();}
          else this.message(message);
        }
      },
    };
    try {
      const session = local
        ? (await import('./local-session.js')).connectLocal({...handlers,seed:Number(params.get("seed")??8237)>>>0,spawnCave})
        : await (await import('./colyseus-session.js')).connectColyseus({
            endpoint: outpostEndpoint(import.meta.env.VITE_OUTPOST_SERVER),
            roomId: params.get('room'),spawnCave,
            ...handlers,
          });
      if (this.ended) {
        await session.close();
        return;
      }
      this.session = session;
      handlers.onStatus('connected');
      if (this.snapshot) this.applySnapshot();
      if (local) el('coop-status').textContent = 'Локальная сессия';
      if (session.roomId) {
        const invite = new URL(location.href);
        invite.searchParams.set('room', session.roomId);
        el('coop-invite').value = invite.href;
        el('coop-invite-row').hidden = false;
        el('coop-invite').onclick = () => el('coop-invite').select();
      }
    } catch (error) {
      if (!this.ended) el('coop-status').textContent = `Не удалось подключиться. ${error.message}`;
    }
  }

  select(kind, force = false) {
    if (!this.grid || (kind && (!this.canPlay() || this.zone !== 'surface'))) return;
    if ((kind || this.inBag) && (this.zone==='surface'||this.mining||[...this.pending.values()].some(a=>a.type==='mine'))) this.sendAction('mine-cancel');
    super.select(kind, force);
  }

  canPlay() {
    return this.connectionStatus === 'connected' && this.position && !this.finished;
  }

  get powerOverride(){return Boolean(this.snapshot?.powerOverride);}
  setPowerOverride(enabled){if(this.zone==='surface')this.sendAction('power-override',{enabled:Boolean(enabled)});}

  sendAction(type, fields = {}, label) {
    if (type !== 'restart' && !this.canPlay()) return;
    if (this.connectionStatus !== 'connected') return;
    if (this.pending.size >= 60 && !['mine-stop','mine-cancel'].includes(type)) return;
    if(['cave-door','sample-claim','field-collect','room-event','mine','freight-load','cave-cable-place','cave-cable-remove','cave-probe-deploy','cave-probe-take','cave-probe-remove','cave-probe-auto','cave-probe-follow','cave-carrier-take'].includes(type)){
      if([...this.pending.values()].some(a=>['cave-door','sample-claim','field-collect','room-event'].includes(a.type)))return;
      this.motion.halt(performance.now(),this.movementCollision(),frame=>this.sendMovement(frame));
      fields={...fields,zone:this.zone,epoch:this.epoch,caveSector:this.zone==='cave'?(this.caveSector??1):1,afterMoveSeq:this.motion.seq??0};
    }
    const id = ++this.commandId;
    this.pending.set(id, { type, fields, label });
    if(type==='fire'){
      fields=worldAim(fields,this.zone==='cave'?this.caveLayout:false);
      this.predictShot(id,fields);
    }
    this.session.send({ type, id, ...fields });
  }

  sendMovement(frame){
    this.session?.send({type:MOVE,...frame,zone:this.zone,epoch:this.epoch,...(this.zone==='cave'?{caveSector:this.caveSector}:this.zone==='passage'?{caveSector:this.passageDepth}:{})});
  }

  predictShot(id,fields){
    const player=this.snapshot.players[this.session.playerId],now=performance.now();
    if(!player?.equipped||now-this.lastVisualShot<carbine.cooldown||this.zone==='facility')return;
    // Use the acknowledged predictor's visual position for an immediate cosmetic
    // effect. Only the server can decide damage or resource changes.
    const position=this.motion.position??player;
    const result=this.zone==='cave'?
      describeCaveShot({...this.snapshot.cave,layout:this.caveLayout},position,fields,now):
      fireCarbine(position,fields,[...Object.values(this.snapshot.enemies),...this.props.filter(p=>naturalResources[p.kind])],carbine,now);
    if(this.zone==='cave'&&result.round.start)result.facing=projectShot(result.round,this.caveLayout);
    this.lastVisualShot=now;
    this.localAim={id,facing:result.facing,until:now+carbine.cooldown};
    this.ownShotIds.set(id,now+4000);
    this.localShots.push({...result.round,time:null,commandId:id});
  }

  paintShots(shots){
    const now=performance.now(),renderTime=this.renderPair?.time??this.snapshot.time;
    for(const [id,until] of this.ownShotIds)if(until<now)this.ownShotIds.delete(id);
    const own=this.session.playerId;
    const toView=(x,y,z)=>{
      if(this.zone==='cave'){
        // Keep the existing flat BASE_YAW wire format.
        const p=withYaw(BASE_YAW,()=>unproject(x,y+z));
        return this.caveLayout.relief.project(p.x,p.y,z);
      }
      const p=withYaw(BASE_YAW,()=>unprojectSurface(x,y+z));
      return projectSurface(p.x,p.y,z);
    };
    const remote=shots.filter(s=>s.ownerId!==own||!this.ownShotIds.has(s.commandId))
      .map(s=>({...s,origin:toView(s.x,s.y,this.zone==='cave'?16:17),end:toView(s.endX,s.endY,9)}));
    drawRounds(this.effects,remote,renderTime);
    for(const shot of this.localShots)if(shot.time===null)shot.time=now;
    this.localShots=this.localShots.filter(s=>now<s.time+s.duration);
    drawRounds(this.effects,this.localShots,now);
  }

  streamRegion(zone, epoch) {
    const start=performance.now();
    const previous=this.motion.server;
    const source=previous&&worldFrame(activeTerrain,previous),target=worldFrame(activeTerrain,this.position);
    this.worldFrame=target;
    const own=this.avatars?.get(this.session.playerId);
    if(previous?.zone==='surface'&&zone!=='surface')this.surfaceApronRecords=captureSurfaceApron(this);
    let retain=false;
    if(epoch===this.epoch&&own&&source&&target&&this.surfaceCamera&&
      (zone==='passage'||previous.zone==='passage')){
      const a=physicalPoint(source,previous),b=physicalPoint(target,this.position);
      retain=Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)<120;
    }
    if(retain){
      this.motion.rebase(source,target,this.position);
      this.surfaceCamera.rebase(source.offset,target.offset);
    }
    if (this.inBag) this.toggleBag(false);
    this.ghost = null;
    this.building = false;
    if(!retain)this.cameras.main.stopFollow();
    disableHeightLens(this.cameras.main);this.heightLens=null;
    if(!retain){this.cameraAnchor=null;this.surfaceCamera=null;}
    this.wallPages?.return?.();
    // Carry the actual upper floor through the roof cut. Static tiles are
    // owned by the same scene and retired at the next stream boundary.
    const descending=retain&&zone==='passage'&&target.depth===source.depth+1;
    const ascending=retain&&zone==='passage'&&source.zone==='cave'&&target.depth===source.depth;
    const keepSurface=descending&&source.zone==='surface';
    const keep=new Set();
    if(keepSurface){
      for(const {image} of this.surfaceGroundStream?.views?.values()??[])if(image.scene)keep.add(image);
    }else{
      this.surfaceGroundStream?.dispose?.();
      if((descending||ascending)&&source.zone==='cave'&&this.floorMesh?.scene)keep.add(this.floorMesh);
    }
    this.apron=ascending?[]:[...keep];this.lowerApron=ascending?[...keep]:[];this.coverBand=undefined;this.lowerCoverBand=undefined;
    for(const image of keep){
      const a=source.offset,b=target.offset;
      image.relocateGround({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
      image.setDepth(-13);
    }
    this.farPropStream?.dispose?.();disposeUndergroundSeams(this);
    for(const obj of [...this.children.list]){
      if(keep.has(obj)||retain&&(obj===own||obj===this.cameraAnchor))continue;
      if(obj.scene)obj.destroy();
    }
    const released=performance.now();
    this.roomEventViews=null;this.roomEventMarkers=[];this.fieldFindViews=null;this.sampleVisual=null;this.shaftVisual=null;hideExpeditionHUD();hideSurfaceSurvey(this);hideCaveFreight();hideCaveHud();hideCaveIndustry();hideCaveSurvey(this);this.freightLanding=null;this.industryVisual=null;this.industryNotice='';this.industryTarget=null;this.passageText=null;this.passageMarkers=[];
    resetWorldVfx(this);
    releaseCaveWallCache(this);
    this.caveDecor=[];this.wardenSite=null;this.caveVfx=null;this.layout=null;this.caveLayout=null;this.motion.relief=null;
    this.epoch = epoch;
    this.zone = zone;
    this.lastInput = '';
    if(!retain){
      this.timeline.reset();
      this.motion.reset(this.position,this.snapshotReceivedAt??performance.now());
    }
    this.localShots=[];this.ownShotIds.clear();this.localAim=null;this.lastVisualShot=-Infinity;
    this.lastUIKey = '';
    this.avatars = new Map();
    if(retain)this.avatars.set(this.session.playerId,own);
    this.unitViews = new Map();
    this.enemyViews = new Map();
    this.staticProps = new Map();this.remoteWorld=null;
    this.units = [];
    this.props = [];
    this.surfacePropsDirty = true;
    this.oreCells = [];
    this.cellPreview = this.add.graphics().setDepth(20000);
    this.effects = this.add.graphics().setDepth(20002);
    const surface = zone === 'surface';
    this.surfaceRelief=surface;
    el('vitals').hidden = zone === 'cave'||zone==='passage';
    el('coop-panel').hidden = zone === 'cave'||zone==='passage';
    el('dock').hidden = !surface;
    el('right').hidden = !surface;
    if (surface) {
      ground(this, WIDTH, HEIGHT);
      surveyCamp(this);
      this.caveMouth = { ...caveMouth };
      drawCaveMouth(this,this.caveMouth);
      const marker=projectSurface(caveMouth.x+caveMouth.w/2,caveMouth.y+caveMouth.h/2);
      this.caveLabel=this.add.text(marker.x,marker.y-28,'[T] Пещера',{
        fontFamily:'monospace',fontSize:'14px',color:'#b7ebd8',backgroundColor:'#1b2029',
      }).setDepth(20001).setOrigin(.5);
      this.grid = drawBuildGrid(this, this.gridPreference);
      for (const prop of createProps()) {
        if(!isFarNatural(prop))createProp(this, prop);
        this.staticProps.set(propId(prop), prop);
        if (prop.kind === 'deposit') this.oreCells.push(prop);
      }
      initClientRemoteSurface(this);initFarPropStream(this,()=>[...this.staticProps.values()],p=>createProp(this,p));
    } else if(zone==='facility') {
      this.grid = this.add.graphics().setVisible(false);
      this.cover = drawFacility(this);
      this.creature = this.add.graphics();
    } else if(zone==='passage'){
      const player=this.snapshot.players[this.session.playerId];this.passageDepth=player.passageDepth;
      this.layout=this.caveLayout=target.layout;
      this.motion.relief=this.layout.relief;this.grid=this.add.graphics().setVisible(false);
      drawPassageTerrain(this);this.surfaceApronProps=this.passageDepth===1?attachSurfaceApron(this,this.surfaceApronRecords,target.offset):[];updateRoof(this,this.position);this.passageText=createPassageText(this);
    } else {
      this.grid = this.add.graphics().setVisible(false);
      this.caveSector=this.snapshot.cave.sector;
      this.caveLayout=surveyCave(this.snapshot.cave.sector);
      this.layout=this.caveLayout;this.motion.relief=this.caveLayout.relief;
      if(this.mapEpoch!==epoch){this.mapEpoch=epoch;this.visitedCaves=new Map();}
      this.visitedCaves??=new Map();
      if(!this.visitedCaves.has(this.caveSector))this.visitedCaves.set(this.caveSector,new Set());
      this.visitedCave=this.visitedCaves.get(this.caveSector);
      this.expedition={kills:new Set(this.layout.rooms.keys()),visited:this.visitedCave,scanner:0,sample:this.snapshot.cave.expedition};
      const active=new Set(this.snapshot.cave.veins.map(v=>v.id));
      this.depleted=new Set();
      for(const [row,line] of this.layout.grid.entries())for(const [col,cell] of line.entries())
        if((cell==='c'||cell==='d') && !active.has(row*line.length+col))this.depleted.add(row*line.length+col);
      for(const id of this.snapshot.cave.excavated??[])this.depleted.add(id);
      excavationOpen(this.layout,this.depleted);
      this.veins=[]; this.vents=[]; this.enemies=[];
      Cave.prototype.drawTerrain.call(this);
      this.wardenSite=caveCreatureSpawns(this.layout,this.caveSector).find(isCaveBoss)??null;
      createCaveLair(this,this.wardenSite);
      this.caveCreatures=new Map();
      this.caveText=this.add.text(16,16,'',{
        fontFamily:'monospace',fontSize:'15px',color:'#d9efed',
        backgroundColor:'#171824',padding:{x:9,y:7},
      }).setScrollFactor(0).setDepth(20001).setVisible(false);
      this.radar=this.add.graphics().setScrollFactor(0).setDepth(20000);
      this.lastMapKey='';
    }
    this.dust=driftingDust(this,!surface);
    const corners = footprint(0, 0, surface ? WIDTH : this.caveLayout ? this.caveLayout.relief.width : FACILITY.width, surface ? HEIGHT : this.caveLayout ? this.caveLayout.relief.heightUnits : FACILITY.length);
    const xs=corners.map(p=>p.x),ys=corners.map(p=>p.y);
    const bounds=surface?surfaceBounds(WIDTH,HEIGHT):{left:Math.min(...xs),right:Math.max(...xs),top:Math.min(...ys),bottom:Math.max(...ys)};
    this.cameras.main.setBackgroundColor(zone==='facility'?'#18121f':transitionAtmosphere(this.layout,this.position).background)
      .setBounds(bounds.left,bounds.top-145,bounds.right-bounds.left,bounds.bottom-bounds.top+145);
    if(retain){
      const relief=this.caveLayout?.relief??null,rig=this.surfaceCamera;
      rig.relief=relief??true;rig.suspendedBounds=null;
      this.cameraAnchor.setPosition(rig.anchor.x,rig.anchor.y);
      this.cameras.main.removeBounds().centerOn(rig.anchor.x,rig.anchor.y);
      this.heightLens=enableHeightLens(this,this.cameras.main,this.motion.position,relief);
    }
    this.lastStreamMetrics={zone,depth:target?.depth??0,retain,releaseMs:released-start,totalMs:performance.now()-start,material:this.lastRegionPreparation??null};
  }

  applySnapshot() {
    const { snapshot } = this;
    if(snapshot.cave.generator!==GENERATOR_VERSION)throw new Error('Несовместимая версия мира');
    if(snapshot.cave.seed!==activeTerrain.seed)useTerrain(createTerrain(snapshot.cave.seed));
    const player = snapshot.players[this.session.playerId];
    if (!player) return;
    el('hud').hidden = false;
    this.position = player;
    if (player.zone !== this.zone || snapshot.epoch !== this.epoch) this.streamRegion(player.zone, snapshot.epoch);
    if(player.zone==='passage'&&player.passageDepth!==this.passageDepth)this.streamRegion(player.zone,snapshot.epoch);
    if(player.zone==='cave' && snapshot.cave.sector!==this.caveSector){
      this.streamRegion(player.zone,snapshot.epoch);
    }
    const previousStone=this.bag.stone??0,previousMining=this.mining?.target.kind;
    Object.assign(this.bag, snapshot.bag, { coreHealth: snapshot.coreHealth });
    if(this.zone==='cave'&&previousMining==='excavation'&&this.bag.stone>previousStone){this.excavationNotice='Проход расширен · +'+(this.bag.stone-previousStone)+' камня';this.excavationNoticeAt=performance.now();}
    Object.assign(this.stock, snapshot.stock);
    this.motion.receive(player,this.snapshotReceivedAt);
    this.timeline.push(snapshot,this.snapshotReceivedAt);
    this.health = player.health;this.gear=createGear({suit:player.suitLevel,cutter:player.cutterLevel});
    this.defenses=defenseTelemetry(snapshot.units);
    this.mining = player.miningKind ? { elapsed: player.miningElapsed, target: { kind: player.miningKind,material:player.miningMaterial } } : null;
    if (this.zone === 'surface') this.applySurfaceSnapshot();
    if(this.zone==='cave'){
      const {veins,enemies}=snapshot.cave;
      const active=new Set(veins.map(v=>v.id));
      const previousDug=this.layout.dug.size;
      for(const id of snapshot.cave.excavated??[])this.layout.dug.add(id);
      for(const [id,view] of this.caveCreatures){
        if(!enemies.some(enemy=>enemy.id===id)){
          if(view.visible&&view.caveMotion)addCaveCreatureDeath(this,{...view.caveMotion,id,species:view.caveSpecies},snapshot.time);
          view.destroy();this.caveCreatures.delete(id);
        }
      }
      for(const vein of this.veins){
        const visible=veins.some(v=>v.id===vein.id)&&annexVisible(this.layout,vein);
        if(vein.view.visible!==visible){vein.view.setVisible(visible);vein.glow?.setLightActive(visible);vein.source?.setLightActive(visible);vein.view.excavationCover?.setVisible(visible);}
      }
      if(this.layout.dug.size!==previousDug)refreshExcavatedWalls(this);
      // A peer can prepare the same material while another player excavates.
      // Keep local speculation first, and never apply a stale map version.
      const targets=snapshot.cave.excavationTargets??[],g=this.caveGroundMaterial;
      if(g&&targets.length&&!g.pendingPreparation&&!targets.includes(g.prepared?.id))prepareCaveExcavation(this,targets[0]);
    }
    if (this.building && !this.stock[this.building]) this.select(false);
    const finished = snapshot.phase === 'won' || snapshot.phase === 'lost';
    if (finished && !this.finished && this.inBag) this.toggleBag(false);
    this.finished = finished;
    el('game-result').hidden = !finished;
    if (finished) el('result-text').textContent = snapshot.phase === 'won'
      ? 'Победа! Все три волны отражены.' : 'Ядро уничтожено.';
    this.updateStatus();
  }

  applySurfaceSnapshot() {
    const {snapshot}=this;
    advanceClientRemoteSurface(this);let propsDirty=this.surfacePropsDirty,unitsDirty=this.surfacePropsDirty,reservesDirty=this.surfacePropsDirty;
    for(const [id,prop] of this.staticProps){
      const state=snapshot.natural[id];
      const wasAlive=prop.kind==='deposit'||prop.hp>0;
      if(state)Object.assign(prop,state);
      const visible=prop.kind==='deposit'||prop.hp>0;
      if(wasAlive!==visible)propsDirty=true;
      if(prop.view?.scene&&prop.view.visible!==visible){
        prop.view.setVisible(visible);prop.crystalLight?.setLightActive(visible);
      }
      if(prop.kind==='deposit'){
        const reserve=snapshot.reserves[id]??(prop.remote?48:prop.reserve);
        if(prop.reserve!==reserve||prop.lastReserveVisual!==reserve){
          prop.reserve=reserve;prop.lastReserveVisual=reserve;reservesDirty=true;
          prop.view?.setAlpha(reserve?0.38+reserve/48*0.62:0);
        }
      }
    }
    for(const [id,building] of this.unitViews){
      if(snapshot.units[id])continue;
      if(building===this.openUnit)this.toggleBag(false);
      destroyProp(building);this.unitViews.delete(id);unitsDirty=propsDirty=true;
    }
    for(const [id,state] of Object.entries(snapshot.units)){
      let building=this.unitViews.get(id),newBuilding=!building;
      if(newBuilding){
        building={id,...state};createProp(this,building);this.unitViews.set(id,building);unitsDirty=propsDirty=true;
      }
      const moved=building.x!==state.x||building.y!==state.y||building.w!==state.w||building.h!==state.h,filterChanged=building.filter!==state.filter;
      Object.assign(building,state);if(moved)propsDirty=true;
      // The contacted ore cell is a stable object. Its reserve changes in
      // place, so drilling need not scan all deposits on every network tick.
      if(building.kind==='drill'&&(newBuilding||moved||filterChanged||this.surfacePropsDirty||building.deposit===undefined||reservesDirty&&!(building.deposit?.reserve>0)))building.deposit=drillOre(building,this.oreCells)??null;
    }
    if(unitsDirty)this.units=[...this.unitViews.values()];
    if(propsDirty)this.props=registerPropIndex([...this.staticProps.values()].filter(p=>p.kind==='deposit'||p.hp>0).concat(this.units,this.caveMouth?[this.caveMouth]:[]));
    this.surfacePropsDirty=false;
    if(this.openUnit&&!this.near(this.openUnit,INTERACT_RANGE))this.toggleBag(false);
  }

  updateStatus() {
    if (!this.snapshot || !this.position) return;
    const { snapshot } = this;
    const setText=(id,text)=>{const node=el(id);if(node.textContent!==text)node.textContent=text;};
    const phaseText=!snapshot.hasCore?'Поставь ядро · 7':snapshot.phase==='prepare'
      ? "Сектор "+snapshot.cave.sector+" · Исследуй пещеру"
      : `Волна ${snapshot.wave} · ${RAID_NAMES[snapshot.cave?.raidKind]??'Фауна'} · Врагов ${Object.values(snapshot.enemies).filter(isRaidEnemy).length}`;
    const elevation=Math.round(terrainHeight(this.position.x,this.position.y)/2)*2;
    const site=this.surfaceRelief?surfaceLocation(activeTerrain,this.position):null;
    setText('game-status',phaseText+(this.surfaceRelief?' · Высота '+(elevation>0?'+':'')+elevation+` · Угроза ${snapshot.threatLevel??0}/5${site?' · '+SITE_NAMES[site.kind]:''}`:''));
    setText('coop-players',`Игроков: ${Object.values(snapshot.players).filter(player => player.connected).length}`);
    setText('power',`${snapshot.online ? '● Сеть' : '○ Нет питания'} ${this.units.filter(unit => unit.powered).length}/${this.units.length}`);
    const pressed=String(snapshot.online);
    if(el('power').getAttribute('aria-pressed')!==pressed)el('power').setAttribute('aria-pressed',pressed);
    el('restart').disabled=this.connectionStatus !== 'connected';
    const machine=inspectionUIKey(this.openUnit),activeCargo=this.openUnit?.kind==='dock'?activeDockCarrier(snapshot.surfaceTransport,this.openUnit):null,cargoKey=activeCargo?[activeCargo.id,activeCargo.status,activeCargo.count,Math.round(activeCargo.x/64),Math.round(activeCargo.y/64)]:null;
    const key=JSON.stringify([this.health,this.gear,this.bag,this.stock,this.building,this.selected,this.inBag,machine,cargoKey,this.openUnit?.kind==='dock'?this.units.filter(u=>u.kind==='dock').map(u=>[dockKey(u),u.hp]):null,
      snapshot.cave?.scanner,snapshot.cave?.rocketModules,snapshot.research,snapshot.cave?.expedition?.stage,snapshot.cave?.expeditionSummary,snapshot.cave?.surfaceFinds?.filter(f=>f.collected).length,snapshot.online,snapshot.powerOverride,this.openUnit?.kind==='relay'?this.units.map(u=>[u.kind,u.x,u.y,u.powered,u.enabled]):this.openUnit?this.units.filter(unit=>unit.powered).length:0]);
    if(key!==this.lastUIKey){this.lastUIKey=key;this.refreshUI();}
  }

  drawAvatars(time, delta) {
    const players = Object.entries(this.snapshot.players).filter(([, player]) => player.zone === this.zone&&(this.zone!=='cave'||(player.caveSector??1)===this.caveSector)&&(this.zone!=='passage'||player.passageDepth===this.passageDepth));
    const present = new Set(players.map(([id]) => id));
    for (const [id, view] of this.avatars) {
      if (!present.has(id)) { view.destroy(); this.avatars.delete(id); }
    }
    for (const [id, player] of players) {
      const own = id === this.session.playerId;
      const sample = own ? this.motion.position ?? player : interpolatedEntity(this.renderPair,player,s=>s.players[id]);
      const foot=(this.surfaceRelief?projectSurface:this.caveLayout?this.caveLayout.relief.project:project)(sample.x,sample.y);
      let view = this.avatars.get(id);
      if (!view) {
        view = this.add.graphics().setPosition(foot.x, foot.y);
        this.avatars.set(id, view);
        if (id === this.session.playerId) {
          const relief=this.caveLayout?.relief??null;
          this.surfaceCamera=new SurfaceCameraRig(relief??this.surfaceRelief);
          if(this.surfaceRelief||relief)this.heightLens=enableHeightLens(this,this.cameras.main,sample,relief);
          const frame=this.surfaceCamera.reset(sample);
          this.cameraAnchor=this.add.zone(frame.x,frame.y,1,1);
          this.cameras.main.setZoom(cameraRenderZoom(this.cameras.main,this.zoom)).centerOn(frame.x,frame.y).startFollow(this.cameraAnchor,false,1,1);
        }
      }
      if(own&&this.cameraAnchor){
        const frame=this.surfaceCamera.update(sample,delta,this.motion.moving);
        this.heightLens?.setPosition(sample,delta,frame.reset);
        applyCameraFrame(this.surfaceCamera,this.cameras.main,this.cameraAnchor,frame);
      }
      const localAim=own&&this.localAim?.until>performance.now()?this.localAim.facing:null;
      const aiming = Boolean(localAim)||(!player.miningKind && player.aimUntil > this.snapshot.time);
      const facing = own&&this.motion.moving?this.motion.facing:reproject({x:sample.facingX,y:sample.facingY},BASE_YAW);
      const walkVector=this.caveLayout?(own?caveDirection(this.caveLayout.relief,sample.x,sample.y,facing.x,facing.y):unproject(facing.x,facing.y)):null;
      renderActor(view, foot, aiming ? localAim??reproject({x:player.aimX,y:player.aimY},BASE_YAW) : facing, false, {
        occlusion:Boolean(this.caveLayout),moving: own ? this.motion.moving : sample.moving, moveFacing: facing, time, aiming,terrainPose:Boolean(this.caveLayout),slope:this.surfaceRelief?surfaceGrade(sample.x,sample.y,facing.x,facing.y):walkVector?caveWorldGrade(this.caveLayout.relief,sample.x,sample.y,walkVector.x,walkVector.y):0,
        recoil:aiming?Math.max(0,1-(own?performance.now()-this.lastVisualShot:this.snapshot.time-player.aimUntil+carbine.cooldown)/125):0,
        mining: player.miningElapsed / gearMiningTime({cutter:player.cutterLevel},player.miningKind==='excavation'?excavationDuration:player.miningKind==='sealed'?1750:MINE_DURATION),gear:{suit:player.suitLevel,cutter:player.cutterLevel},
        equipment: this.zone === 'facility' ? null : localAim&&player.equipped ? 'carbine' : player.miningKind ? 'drill' : player.equipped ? 'carbine' : null,
      });
      view.setAlpha(!player.connected || player.flashUntil > this.snapshot.time ? 0.45 : 1);
      if(player.connected&&this.zone!=='facility'){
        actorVfx(this,id,sample.x,sample.y,own?this.motion.moving:sample.moving,time,player.miningKind?{kind:player.miningKind,material:player.miningMaterial||null}:null);
      }
    }
  }

  drawSurface(time, delta) {
    const { snapshot } = this;
    const playerView = this.avatars.get(this.session.playerId);
    this.effects.clear();
    for (const prop of this.props) {
      if (!prop.view?.scene || prop.kind === 'deposit' || prop.kind === 'belt') continue;
      updateSurfacePropOpacity(prop,playerView,delta,prop.flashUntil>snapshot.time);
    }
    const paintFrame=Math.floor(time/33);
    for (const unit of this.units) {
      if(unit.lastPaintFrame!==paintFrame){
        unit.lastPaintFrame=paintFrame;
        unit.animTime=time;
        unit.frame=Math.floor(time/90);
        const aim=reproject({x:Math.cos(unit.aimAngle),y:Math.sin(unit.aimAngle)},BASE_YAW);
        const angle=unit.aimAngle;
        paintEquipment(unit,Math.atan2(aim.y,aim.x));
        unit.aimAngle=angle;
      }
      unit.marker?.setAlpha(unit.view.alpha);
      const hp = unit.kind === 'relay' ? snapshot.coreHealth : unit.hp;
      const max = unit.kind === 'relay' ? CORE_HEALTH : unit.maxHp;
      if (hp < max) {
        this.effects.fillStyle(0x171b1a).fillRect(unit.view.x - 22, unit.top - 11, 44, 5);
        this.effects.fillStyle(0x94d5aa).fillRect(unit.view.x - 22, unit.top - 11, 44 * Math.max(0, hp) / max, 5);
      }
    }
    for (const [id, view] of this.enemyViews) {
      if (!snapshot.enemies[id]) { view.destroy(); this.enemyViews.delete(id); }
    }
    for (const [id, enemy] of Object.entries(snapshot.enemies)) {
      const sample=interpolatedEntity(this.renderPair,enemy,s=>s.enemies[id]);
      const point=projectSurface(sample.x,sample.y);
      if (!this.enemyViews.has(id)) this.enemyViews.set(id, this.add.graphics().setPosition(point.x, point.y));
      const view = this.enemyViews.get(id);
      const clock=this.renderPair?.time??snapshot.time;
      renderSurfaceCreature(view,point,sample,time,clock);
      if(view.visible){
        drawSurfaceTell(this.effects,sample,clock);
        const max=enemy.maxHealth??3;
        if(enemy.health<max){
          this.effects.fillStyle(0x321f20).fillRect(point.x-10,point.y-27,20,2);
          this.effects.fillStyle(0xe4ae78).fillRect(point.x-10,point.y-27,20*Math.max(0,enemy.health)/max,2);
        }
      }
    }
    updateSurfaceCargoVisual(this,snapshot.surfaceTransport,time,p=>interpolatedEntity(this.renderPair,p,s=>s.surfaceTransport?.carriers.find(c=>c.id===p.id)));
    this.paintShots(Object.values(snapshot.rounds));paintSurfaceHazards(this,snapshot.cave.surfaceHazards,this.renderPair?.time??snapshot.time);

    updateCaveMouthLabel(this,this.caveMouth);
    this.drawCellPreview();
  }

  movementCollision(){
    if(this.zone==='passage'){
      const frame=worldFrame(activeTerrain,this.position);
      return (x,y)=>sheetOpen(activeTerrain,frame,{x,y});
    }
    return this.zone==='cave'?(x,y)=>caveCanStand(this.caveLayout,this.snapshot.cave.veins,x,y):
      this.zone==='facility'?canMoveInFacility:(x,y)=>canStand(x,y,this.props);
  }
  captureMovementInput(now=performance.now()){
    if(!this.position||!this.session||!this.motion.position)return;
    const k=this.keys;
    const x=this.inBag?0:Number(k.D.isDown||k.RIGHT.isDown)-Number(k.A.isDown||k.LEFT.isDown);
    const y=this.inBag?0:Number(k.S.isDown||k.DOWN.isDown)-Number(k.W.isDown||k.UP.isDown);
    this.motion.advance(x,y,0,now,this.movementCollision(),Boolean(this.canPlay()),frame=>this.sendMovement(frame));
  }
  update(time, delta) {
    if (!this.position || !this.session) return;
    updateOrbit(this,delta);
    const now=performance.now();
    this.captureMovementInput(now);
    this.renderPair=this.timeline.sample(now,delta);
    this.drawAvatars(time, delta);
    if(this.zone!=='surface'&&this.surfaceCargoViews?.size)hideSurfaceCargoVisual(this);
    if (this.zone === 'surface') {
      prepareSurfacePassage(this);this.drawSurface(time, delta);surfaceExpeditionHUD(this,this.snapshot.cave.expedition,this.session.playerId,this.caveMouth);updateSurfaceSurvey(this,time);paintFieldFinds(this,this.snapshot.cave.surfaceFinds);}
    else if(this.zone==='facility') {
      drawFacilityCreature(this.creature, this.renderPair?.time ?? this.snapshot.time);
      const view = this.avatars.get(this.session.playerId);
      this.cover.setAlpha(view.y < this.cover.y && Math.abs(view.x - this.cover.x) < 110 ? 0.4 : 1);
    } else if(this.zone==='passage'){
      updatePassageVisual(this,this.passageDepth);updateCaveOcclusion(this,[...this.avatars.values()],delta);
    } else {
      this.drawCave(time);
      updateCaveOcclusion(this,[...this.avatars.values()],delta);
    }
    const camera = this.cameras.main;
    camera.setZoom(Phaser.Math.Linear(camera.zoom, cameraRenderZoom(camera,this.zoom), 1 - Math.exp(-delta / 165)));
    this.dust?.(time);
    updateWorldVfx(this,time,delta);
  }

  drawCave(time) {
    updateCaveGardenStream(this);
    const cave=this.snapshot.cave,clock=this.renderPair?.time??this.snapshot.time;
    const events=roomEvents(this.layout,new Set(cave.roomEventClaims??[]),cave.veins),trial=readTrialSnapshot(cave.roomTrial);paintRoomEvents(this,events,cave.enemies);
    this.expedition.sample=cave.expedition;paintExpeditionSample(this,cave.expedition);paintCaveShaft(this,cave.expedition);
    const entry=Object.entries(this.snapshot.units).find(([,unit])=>unit.kind==='freight'&&unit.hp>0);
    const station=entry?{id:entry[0],...entry[1]}:null;
    updateCaveFreight(this,station,this.bag,(resource,quantity,feedback)=>this.sendAction('freight-load',{unitId:station.id,resource,quantity},moved=>{feedback('Отправлено: '+moved+' ед.');return 'Груз отправлен на поверхность';}));

    this.effects.clear();
    drawCaveCreatureDeaths(this.effects,this,this.caveLayout,clock);paintTrialPulse(this.effects,this.layout,trial,clock);
    for(const enemy of cave.enemies){
      if(!this.caveCreatures.has(enemy.id))this.caveCreatures.set(enemy.id,this.add.graphics());
      const sample=interpolatedEntity(this.renderPair,enemy,s=>s.cave.enemies.find(e=>e.id===enemy.id));
      const p=this.caveLayout.relief.project(sample.x,sample.y);
      const view=this.caveCreatures.get(enemy.id);view.caveSpecies=sample.species;
      if(!annexVisible(this.layout,sample)){view.setVisible(false);continue;}
      const pose=caveCreaturePose(view,sample,time,clock);
      if(caveActorVisible(this,view,p,isCaveBoss(sample)?220:120)){
        renderActor(view,p,null,sample.flash>clock,pose);
        if(sample.charge||sample.chargeImpactAt>clock)drawCaveAttack(this.effects,this.caveLayout,sample,clock,'charge');
        if(sample.windup)drawCaveAttack(this.effects,this.caveLayout,sample,clock,'spore');
        if(sample.species!=='spindle'&&(sample.pulseAt||sample.pulseFlashAt>clock))drawCaveAttack(this.effects,this.caveLayout,sample,clock,'pulse');
      }
      if(sample.species==='spindle'&&(sample.pulseAt||sample.pulseFlashAt>clock))drawCaveAttack(this.effects,this.caveLayout,sample,clock,'pulse');
    }
    for(const vent of cave.vents)if(annexVisible(this.layout,vent))drawCaveVent(this.effects,vent,clock,this.caveLayout,true);
    for(const spore of cave.spores){
      const sample=spore.id?interpolatedSpore(this.renderPair,spore,this.snapshot.time):spore;
      if(sample)drawCaveSpore(this.effects,sample,clock,this.caveLayout);
    }
    this.paintShots(cave.shots);
    const near=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
    let hint="F — добыть кристаллы · ЛКМ — стрелять";
    const pointer=this.input.activePointer,screen=this.cameras.main.getWorldPoint(pointer.x,pointer.y),at=this.motion.position??this.position;
    const targetId=caveMiningAim(this.layout,cave.veins,at,screen);
    const candidate=caveMineTarget(this.layout,cave.veins,at,targetId);
    updateCaveIndustryVisual(this,cave.industry,station,cave.veins,this.bag,this.stock,targetId,(type,fields,feedback)=>{
      this.industryNotice='';this.sendAction(type,fields,moved=>{const message=type==='cave-probe-deploy'?'Модуль установлен':type==='cave-cable-place'?'Кабель подключён':'Операция выполнена';feedback(message);return message;});
    },time);

    if(candidate)hint=candidate.excavation?(shaftSite(this.layout)?.gateId===candidate.id?'F — вскрыть трещину в породе':this.layout.annexes?.some(a=>a.gateId===candidate.id)?'F — вскрыть боковую полость':candidate.geology?'F — '+candidate.geology.name+' · месторождение':'F — копать базальт'):candidate.sealed?'F — вскрыть хрупкую породу':'F — добыть кристаллы';
    const visiblePosition=this.motion.position??this.position;
    const event=nearbyRoomEvent(events,visiblePosition);if(event)hint=roomEventHint(event,cave.enemies,this.health,trial);
    const passage=chooseCavePassage(this.layout,visiblePosition,cave.expedition);
    if(passage==='surface')hint='Иди по склону вверх';
    if(passage==='ascend')hint='Иди по склону вверх';
    if(passage==='descend')hint='Иди по наклонному проходу глубже';
    if(passage==='locked')hint='Разлом заперт: нужен анализатор на базе';
    if(cave.expedition?.stage==='available'&&sampleSite(this.layout)&&near(sampleSite(this.layout),visiblePosition)<SAMPLE_RANGE)hint='T — забрать глубинный образец';
    if(trial.active)hint=`Испытание жилы · ${Math.ceil((12000-trial.active.elapsed)/1000)} с · останься в камере`;
    if(this.mining)hint=`Добыча · ${Math.min(100,Math.floor(100*this.mining.elapsed/gearMiningTime(this.gear,this.mining.target.kind==='excavation'?excavationDuration:this.mining.target.kind==='sealed'?1750:MINE_DURATION)))}%`;
    const aliveWarden=cave.enemies.some(isCaveBoss),wardenKey=this.snapshot.epoch+':'+cave.sector;
    if(this.wardenEncounter?.key!==wardenKey)this.wardenEncounter={key:wardenKey,alive:aliveWarden,defeatedAt:-Infinity};
    if(this.wardenEncounter.alive&&!aliveWarden)this.wardenEncounter.defeatedAt=clock;
    this.wardenEncounter.alive=aliveWarden;
    if(clock-this.wardenEncounter.defeatedAt<2600)hint=(this.wardenSite?caveCreatureProfile(this.wardenSite).name:'Страж')+' повержен';
    if(performance.now()-(this.excavationNoticeAt??-Infinity)<1800)hint=this.excavationNotice;
    if(performance.now()-(this.medgelNoticeAt??-Infinity)<1800)hint=this.medgelNotice;
    const encounter=caveCreatureStatus(cave.enemies,this.position,clock);
    const radio=baseRadio({phase:this.snapshot.phase,coreHealth:this.snapshot.coreHealth,nextWaveIn:this.snapshot.nextWaveAt-this.snapshot.time,hasCore:this.snapshot.hasCore,defenses:this.defenses,raidSignal:cave.raidSignal});
    updateCaveHud({title:sectorTitle(cave.sector),depth:cave.sector,health:this.health,gear:this.gear,bag:this.bag,radio,hint,guidance:sampleHint(cave.expedition,this.session.playerId,cave.sector,aliveWarden),encounter});
    const caveHint=sectorTitle(cave.sector)+" · уровень "+cave.sector+" · Здоровье "+this.health+gearSummary(this.gear)+radio+"\n"+describeMaterials(this.bag,['stone','crystal','resonite','hematite','cuprite'])+"\n"+describeMaterials(this.bag,['cassiterite','sulfur','membrane','medgel'])+"\n"+sampleHint(cave.expedition,this.session.playerId,cave.sector,aliveWarden)+"\n"+hint+(encounter?"\n"+encounter:"");
    if(this.caveText.text!==caveHint)this.caveText.setText(caveHint);
    const camera=this.cameras.main, z=cameraRenderZoom(camera,1)/camera.zoom;
    this.caveText.setScale(z).setPosition(camera.width/2+(16-camera.width/2)*z,camera.height/2+(16-camera.height/2)*z);
    updateCaveEnvironment(this,time,clock);
    this.expedition.scanner=cave.scanner;
    Cave.prototype.drawMap.call(this);updateCaveSurvey(this,time);updateUndergroundSeams(this);
    this.radar.setScale(z).setPosition(camera.width/2*(1-z),camera.height/2*(1-z));
  }
}
