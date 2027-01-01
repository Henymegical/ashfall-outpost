import {volumeSessionRequested} from './volume-session.js';
import {attachVolumePlanet,volumeWorldRequested} from './volume-planet-adapter.js';
import {LEGACY_ORIGIN} from '../shared/simulation/volume-chart.js';
import {legacyPassageEnabled} from './navigation-mode.js';
import {DOCK_STAGE,createSurfaceTransport,stepSurfaceTransport,nearbyRecoverableCargo,recoverSurfaceCargo} from '../shared/simulation/surface-transport.js';
import {updateSurfaceCargoVisual,surfaceCargoHint} from './surface-transport-visual.js';
import {createGroundResearch} from '../shared/simulation/ground-research.js';
import {initSoloRemoteSurface,advanceSoloRemoteSurface} from './remote-surface-state.js';
import {recordRemoteProp} from '../shared/simulation/remote-world.js';
import {prepareSurfacePassage} from './underground-seams-visual.js';
import {registerPropIndex,invalidatePropIndex,somePropNear} from '../shared/simulation/prop-index.js';
import {advanceSoloCaveIndustry} from './cave-industry-state.js';
import {WorldJourney} from './world-journey.js';

import {FREIGHT_MOUTH_RANGE,freightBlocksEntrance,upgradeFreight} from '../shared/simulation/freight.js';
import {initFarPropStream,isFarNatural} from './surface-prop-stream.js';
import {refreshSurfaceGrid} from './surface-build-grid.js';
import {surfaceHazardSites,surfaceHazardHit} from '../shared/simulation/surface-hazards.js';
import {paintSurfaceHazards} from './surface-hazard-visual.js';
import {createGear,upgradeGear,gearDamage,gearMiningTime} from '../shared/simulation/expedition-gear.js';
import {advanceEnergy} from '../shared/simulation/factory.js';
import {createSurfaceEcology,advanceSurfaceEcology,reconcileSurfaceFauna,createRaid,isRaidEnemy,stepSurfaceEnemy,restoreSurfaceEnemy,surfaceNoise,surfaceProfile,surfaceLoot,surfaceLocation,SITE_NAMES,RAID_NAMES} from '../shared/simulation/surface-ecology.js';
import {stepEnemy,damagePlayer,damageBuilding,damageCreature,advanceRounds,fireTurret,turretTarget} from '../shared/simulation/combat.js';
import {renderSurfaceCreature,drawSurfaceTell} from './surface-ecology-visual.js';
import {activeTerrain} from '../shared/simulation/terrain.js';
import {summarizeFrames} from './frame-metrics.js';
import {healAtStation,assembleRocketModule,ROCKET_MODULES,packMedgel,useMedgel} from '../shared/simulation/base-services.js';
import {selectCaveProgress} from './expedition-progress.js';
import {fieldFinds,nearbyFieldFind,collectFieldFind} from '../shared/simulation/frontier-find.js';
import {paintFieldFinds} from './frontier-find-visual.js';
import {initSurfaceSurvey,updateSurfaceSurvey,hideSurfaceSurvey} from './surface-survey.js';
import {surfaceExpeditionHUD,hideExpeditionHUD} from './expedition-visual.js';
import {makeExploration,installSample} from '../shared/simulation/expedition.js';
import {actorVfx,updateWorldVfx} from './world-vfx.js';
import {setupGraphicsFinish} from './graphics-postfx.js';
import {setupFogToggle} from './fog-settings.js';
import {canEnterSurfaceCave} from '../shared/simulation/cave.js';
import {canUpgradeScanner,mineOre,MINE_DURATION} from '../shared/simulation/actions.js';
import {surfaceOreName,surfaceOreKey} from '../shared/simulation/surface-geology.js';
import {isPrimaryPress,isSecondaryPress,shotPose} from './fire-input.js';
import {outputArrow} from './projection.js';
import {worldAim,worldShot} from '../shared/simulation/shot.js';
import {selectWorld,restoreWorld,autosave} from './save-world.js';
import {createTerrain,useTerrain} from '../shared/simulation/terrain.js';
import {bindOrbit,updateOrbit,updateSurfacePropOpacity} from './orbit-view.js';
import {enableHeightLens,cameraRenderZoom} from './height-lens.js';
import {SurfaceCameraRig,applyCameraFrame} from './surface-camera.js';
import { unit, items, slots, outputs, supply, tick, take, beltInput, drillOre, outputCell, rotateOutput, outputLanes, restoreStock } from './factory.js';
import { setupUI } from './ui.js';
import { machineResources, depositResource, totalCargo, recoverCargoForDismantle } from './inventory.js';
import { inspectionTarget, isInspectableBuilding } from './ui-model.js';
import Phaser from 'phaser';
import { WIDTH, HEIGHT, CELL, SPAWN, createProps, canStand, gameState, naturalResources } from './world.js';
import { cameraSettings,project } from './projection.js';
import {projectSurface,unprojectSurface,surfaceFootprint,surfaceLine,surfaceBounds,surfaceDirection,surfaceGrade,isLevelFootprint,terrainHeight} from '../shared/simulation/terrain.js';
import {moveActor} from '../shared/simulation/world.js';
import { Facility } from './facility.js';
import { caveEntry, caveMouth, drawCaveMouth, updateCaveMouthLabel } from './cave.js';
import { Coop } from '../coop-build/src/coop/scene.js';
import { driftingDust, surveyCamp } from './atmosphere.js';
import { ground, createProp, paintEquipment, placeActor } from './primitives.js';
import { carbine, drawRounds } from './projectiles.js';
import { PixelBrush } from './pixel-brush.js';
import './style.css';
import './ashfall-terminal.css';
const gameVersionLabel=document.getElementById('game-version');
const hostedBuildCommit=document.querySelector('meta[name=ashfall-build-commit]')?.content;
const gameCommit=/^[a-f0-9]{40}$/.test(hostedBuildCommit??'')?hostedBuildCommit.slice(0,7):__ASHFALL_COMMIT__;
if(gameVersionLabel)gameVersionLabel.textContent=__ASHFALL_VERSION__+' · '+gameCommit;


const surfaceReturn = { x: 1728, y: 785 };
const BUILD_RANGE = 280;
const MINE_RANGE = 48;
const INTERACT_RANGE = 112;
const status = document.getElementById('game-status');

class Planet extends Phaser.Scene {
  constructor() {
    super('Planet');
  }

  create({ returning, position, gridVisible } = {}) {
    this.viewAngle=cameraSettings.yaw;
    this.surfaceRelief=true;
    const {seed,save,campaignSelection}=selectWorld();
    this.seed=seed;this.campaignSelection=campaignSelection;this.volumeMode=volumeWorldRequested();
    useTerrain(createTerrain(seed,this.volumeMode?{extended:false,remote:false}:{}));
    this.props = this.volumeMode?[]:createProps();
    if(!this.volumeMode) this.props.push({ ...caveMouth });registerPropIndex(this.props);
    this.surfaceFinds=this.volumeMode?[]:fieldFinds(activeTerrain,this.props,save?.surfaceFinds);this.surfaceHazards=surfaceHazardSites(activeTerrain,this.props,this.surfaceFinds);this.baseSurfaceHazards=this.surfaceHazards;this.hazardHits=new Map();
    this.depletedCaveVeins = new Set();
    this.gear=createGear();this.research=createGroundResearch();this.surfaceTransport=createSurfaceTransport();this.expedition = {sector:1, scanner:0, kills:new Set(), visited:new Set(), sample:makeExploration(),rocketModules:0};
    this.caveEnteredAt = null;this.portalCooldownUntil=0;
    const cavePreview=!this.volumeMode&&!returning&&new URLSearchParams(location.search).get("spawn")==="cave";
    this.position = { ...(position || (cavePreview?caveEntry:returning ? surfaceReturn : SPAWN)) };
    this.facing = { x: 1, y: 0 };
    this.weapon = carbine;
    this.equipped=true;
    this.playerShotAt = undefined;
    this.building = false;
    this.notice = '';
    this.dir=2;
    this.portLane=0;
    this.powerOverride=false;
    this.units=this.volumeMode?[]:[unit('relay',1088,832),unit('crate',1024,1088)];
    if(save)restoreWorld(this,save,cavePreview);
    this.props.push(...this.units);registerPropIndex(this.props);
    this.oreCells=this.props.filter(p=>p.kind==='deposit');if(!this.volumeMode)initSoloRemoteSurface(this,save);
    this.debris=[];
    if(!this.volumeMode){ground(this, WIDTH, HEIGHT);this.dust=driftingDust(this,false);surveyCamp(this);}else this.dust=()=>{};
    this.grid = this.add.graphics().setDepth(-1).setVisible(false);
    this.grid.setVisible(Boolean(gridVisible));
    this.gridPreference = Boolean(gridVisible);
    if(!this.volumeMode)refreshSurfaceGrid(this,this.grid,true);
    this.cellPreview = this.add.graphics().setDepth(20000);
    this.pointerInGame = false;
    this.input.on('pointermove', () => { this.pointerInGame = true; });
    this.input.on('gameout', () => { this.pointerInGame = false; });
    this.props.forEach(prop=>{if(this.volumeMode||!isFarNatural(prop))this.drawProp(prop);});
    if(!this.volumeMode)initFarPropStream(this,()=>this.props,p=>this.drawProp(p));
    const power=document.getElementById('power');
    this.input.mouse.disableContextMenu();
    this.refreshPower=()=>{
      this.online=supply(this.units,this.powerOverride);
      for(const p of this.units)if(p.kind==='drill')p.deposit=drillOre(p,this.oreCells);
      const all=this.units.every(p=>p.enabled);
      power.textContent=(this.online?'● Сеть':'○ Нет питания')+'  '+this.units.filter(p=>p.powered).length+'/'+this.units.length;
      power.title=all?'Отключить всё':'Включить всё';
      power.setAttribute('aria-pressed',String(this.online));
      this.units.forEach(p=>paintEquipment(p));
    };
    power.onclick=()=>{
      const enabled=!this.units.every(p=>p.enabled);
      for(const p of this.units)p.enabled=enabled;
      this.refreshPower();
      power.blur();
    };
    this.refreshPower();
    this.events.on('pause',()=>{document.getElementById('hud').hidden=true;hideExpeditionHUD();hideSurfaceSurvey(this);});
    this.events.on('resume',()=>{
      updateOrbit(this,0);
      document.getElementById('hud').hidden=false;
      if(this.caveEnteredAt===null)return;
      this.caveEnteredAt=null;
      this.message(this.caveReport);
      this.updateStatus();
    });
    const cave = projectSurface(caveMouth.x+caveMouth.w/2,caveMouth.y+caveMouth.h/2);
    this.caveLabel = this.add.text(cave.x, cave.y - 21, 'Пещера', {
      fontFamily: 'monospace', fontSize: '13px', color: '#b7ebd8',
      backgroundColor: '#1b2029', padding: { x: 5, y: 3 },
    }).setOrigin(0.5).setDepth(20001).setVisible(false);
    this.player = this.add.graphics();
    this.drawPlayer();
    this.health=save?.health??100;
    this.ecology=createSurfaceEcology(activeTerrain,save?.surfaceEcology);
    this.enemies=(save?.enemies??[]).map(e=>({...restoreSurfaceEnemy(e),view:this.add.graphics()}));
    this.threatLevel=0;this.nextWaveIn=170000;this.lastBaseFrame=-1;
    this.wave=save?.wave??0;
    this.phase=save?.phase??'prepare';

    this.effects = this.add.graphics().setDepth(20002);
    this.rounds = [];
    this.nextShot = 0;


    this.keys = this.input.keyboard.addKeys('W,A,S,D,UP,LEFT,DOWN,RIGHT,G,R,L,Y,T,F,B,N,P,O,ESC,SPACE,I,X,Z,C,V,H,K,ONE,TWO,THREE,FOUR,FIVE,SIX,SEVEN,EIGHT,NINE,ZERO');
    this.input.keyboard.addCapture(['UP', 'LEFT', 'DOWN', 'RIGHT']);
    if(!this.volumeMode)bindOrbit(this);
    this.keys.G.on('down', (_, event) => {
      if(this.journey?.view)return;
      if (!event.repeat&&!this.inBag) {
        this.gridPreference = !this.gridPreference;
        this.grid.setVisible(this.gridPreference || this.building);
      }
    });
    const camera = this.cameras.main;
    const bounds=surfaceBounds(WIDTH,HEIGHT);
    camera.setBounds(bounds.left,bounds.top-100,bounds.right-bounds.left,bounds.bottom-bounds.top+100);
    camera.setBackgroundColor('#17111d');
    this.zoom = 1.5;
    this.surfaceCamera=new SurfaceCameraRig(true);
    this.heightLens=enableHeightLens(this,camera,this.position);
    const framing=this.surfaceCamera.reset(this.position);
    this.cameraAnchor=this.add.zone(framing.x,framing.y,1,1);
    camera.setZoom(cameraRenderZoom(camera,this.zoom)).centerOn(framing.x,framing.y).startFollow(this.cameraAnchor,false,1,1);
    setupUI(this,volumeSessionRequested()?{bag:gameState,dispatch:(type,fields,label)=>this.volumePlanet?.dispatch?.(type,fields,label)}:{});if(!this.volumeMode)initSurfaceSurvey(this);
    if(save)Object.assign(this.stock,restoreStock(save.stock,save.starterStockVersion));
    if(!volumeSessionRequested())autosave(this);else this.saveProgress=()=>{};
    const bind=(key,fn)=>this.keys[key].on('down',(_,event)=>{
      if(this.journey?.view)return;
      if(event.repeat || (this.volumePlanet?.menuOpen&&key!=='ESC') || (event.target?.closest?.('input,textarea,[contenteditable=true]')) || (this.inBag && !['I','ESC'].includes(key) && !(this.openUnit&&['T','R','Z','C'].includes(key)) && !(this.openUnit?.kind==='relay'&&key==='J')))return;
      fn();
    });
    this.keys.J=this.input.keyboard.addKey('J');
    this.upgradeScanner=()=>{
      if(!this.atSurveyCore()){this.message('Калибровка доступна рядом с ядром форпоста');return;}
      if(installSample(this.expedition.sample)){this.message('Глубинный анализатор установлен: радиус карты пещеры увеличен');this.updateStatus();this.saveProgress?.();return;}
      if(this.expedition.scanner>=3){this.message('Сканер полностью настроен');return;}
      if(gameState.crystal<4 || gameState.metal<2){this.message('Для сканера нужны 4 кварца и 2 керамики');return;}
      gameState.crystal-=4;
      gameState.metal-=2;
      this.expedition.scanner++;
      this.message('Сканер улучшен · на карте видно больше проходов');
      this.updateStatus();
    };
    bind('J',()=>this.upgradeScanner());
    bind('I',()=>this.toggleBag());
    bind('ESC',()=>{if(this.volumePlanet?.menuOpen){this.volumePlanet.closePauseMenu?.();return;}if(this.inBag){this.toggleBag(false);return;}if(this.building||this.volumePlanet?.levelMode||this.volumePlanet?.headPlacement||!this.volumeMode){this.select(false);return;}this.volumePlanet?.togglePauseMenu?.();});
    bind('R',()=>this.volumeMode?this.interact('R'):this.repair());
    bind('L',()=>{if(this.volumeMode)this.repair();});
    bind('Y',()=>{if(this.volumeMode)this.volumePlanet?.toggleLevel?.();});
    bind('T',()=>{
      if(this.openUnit){this.toggleBag(false);return}
      if(!this.volumeMode&&canEnterSurfaceCave(this.position,caveMouth)){
        if(!legacyPassageEnabled()){this.message('Подойди к открытому склону и иди вниз');return;}
        this.select(false);
        this.mining=null;
        this.caveEnteredAt=this.game.loop.time;
        selectCaveProgress(this,1);
        this.journey.shortcut(1);
        return;
      }

      const cargo=nearbyRecoverableCargo(this.surfaceTransport,this.position);if(cargo){const result=recoverSurfaceCargo(this.surfaceTransport,{...this.position,zone:'surface',bag:gameState},cargo.id);if(!result.error){this.message('Груз капсулы · +'+result.moved);this.updateStatus();this.saveProgress?.();}return;}
      const find=nearbyFieldFind(this.surfaceFinds,this.position);
      if(find){const r=collectFieldFind(this.surfaceFinds,{...this.position,bag:gameState},find.id);if(!r.error){this.message(find.name+' · +'+r.moved);this.updateStatus();this.saveProgress?.();}return;}
      const hovered=this.pointerInGame?this.targetUnit():null;
      const near=this.volumeMode?this.volumeInspectionTarget?.(hovered,INTERACT_RANGE):inspectionTarget(this.position,this.units,hovered,INTERACT_RANGE);
      if(near)this.inspectMachine(near);
      else this.message('Подойди к постройке · T — открыть');
    });
    bind('SPACE',()=>{if(this.volumeMode){if(this.volumePlanet)this.volumePlanet.jumpPending=true;return;}if(this.phase==='prepare' && this.hasCore())this.startWave()});
    bind('B',()=>this.select('turret'));
    bind('N',()=>this.select('drill'));bind('P',()=>{if(this.volumeMode)this.select('battery');});bind('O',()=>{if(this.volumeMode)this.select('cooler');});
    ['ONE','TWO','THREE','FOUR','FIVE','SIX','SEVEN','EIGHT','NINE','ZERO'].forEach((key,i)=>bind(key,()=>this.select(this.volumeMode&&i===8?'feeder':this.volumeMode&&i===9?'freight':slots[i])));
    bind('F',()=>this.mine());
    bind('K',()=>this.useFieldMedgel());
    bind('H',()=>{if(this.volumePlanet?.dispatch){this.volumePlanet.dispatch('equip');return;}this.equipped=!this.equipped;this.message(this.equipped?'Карабин экипирован':'Оружие убрано')});
    for(const key of ['X','Z','C','V']) bind(key,()=>this.interact(key));
    this.input.on('pointerdown',pointer=>{
      if(this.journey?.view)return;
      if(this.inBag||this.volumePlanet?.menuOpen)return;
      if(this.volumePlanet?.headPlacement){if(isSecondaryPress(pointer))this.volumePlanet.headPlacement=false;else if(isPrimaryPress(pointer))this.volumePlanet.placeHead();return;}
      if(this.volumePlanet?.levelMode){if(isSecondaryPress(pointer))this.volumePlanet.toggleLevel(false);else if(isPrimaryPress(pointer))this.volumePlanet.applyLevel(pointer);return;}
      if(isSecondaryPress(pointer)){
        if(this.building){this.select(false);return}
        const p=this.targetUnit();
        if(p){
          if(isInspectableBuilding(p)&&!pointer.event?.shiftKey)this.inspectMachine(p);
          else if(this.near(p,BUILD_RANGE)){if(this.volumePlanet?.dispatch)this.volumePlanet.dispatch('power',{unitId:p.id});else{p.enabled=!p.enabled;this.refreshPower()}}
          else this.message('Подойди ближе к постройке');
        }
        return;
      }
      if(!isPrimaryPress(pointer))return;
      if(!this.building){this.mining=null;this.firePlayer(pointer);return}
      const cell=this.getCell(pointer),reason=this.placementError(cell);
      if(reason){this.message(reason);return}
      const kind=this.building;if(this.volumePlanet?.dispatch){this.volumePlanet.dispatch('build',{kind,x:cell.x,y:cell.y,dir:this.dir,portLane:this.portLane});return;}const p=unit(kind,cell.x,cell.y,this.dir,this.portLane);
      p.hp=this.savedHp?.[kind]?.pop()??100;
      this.stock[kind]--;
      this.units.push(p);
      this.props.push(p);invalidatePropIndex(this.props);
      this.drawProp(p);
      this.refreshPower();
      if(kind!=='belt'||!this.stock[kind])this.select(false);
      this.updateStatus();
    });
    this.input.on('wheel', (_pointer, _objects, _dx, dy) => {
      const target=this.journey?.view??this;
      if (!this.inBag && dy) target.zoom = Phaser.Math.Clamp(target.zoom - Math.sign(dy) * 0.12, 0.75, 1.65);
    });
    this.updateStatus();
    this.events.once('shutdown', () => { status.textContent = ''; });
    if(this.volumeMode){attachVolumePlanet(this,save);return;}
    this.journey=new WorldJourney(this);
    if(cavePreview)this.journey.shortcut(1);
    else if(!returning)this.journey.restore(save?.journey);
  }

  drawProp(p){
    if(p.kind==='cave')drawCaveMouth(this,p);
    else createProp(this,p,false);
  }

  hasCore(){ return this.units.some(p=>p.kind==='relay') }
  setPowerOverride(enabled){this.powerOverride=Boolean(enabled);this.refreshPower?.();}

  atSurveyCore(){ return canUpgradeScanner(this.position,this.units); }
  upgradeFreightStation(p){
    const player={...this.position,zone:'surface',bag:gameState},result=upgradeFreight(p,player);
    if(!result.error){this.saveProgress?.();this.updateStatus();}
    return result;
  }

  upgradeFieldGear(p,kind){
    const player={...this.position,zone:'surface',gear:this.gear,bag:gameState};const result=upgradeGear(p,player,kind,this.expedition.sample);
    if(!result.error){this.gear=player.gear;this.saveProgress?.();this.updateStatus();}return result;
  }

  healAt(p){
    const patient={...this.position,zone:'surface',health:this.health};
    const result=healAtStation(p,patient);if(!result.error){this.health=patient.health;this.message('Медстанция: +'+result.moved+' здоровья');this.saveProgress?.();}
    else this.message({'no-power':'Нужно питание','not-ready':'Загрузи волокно и дождись готовности','out-of-range':'Подойди к медстанции','full':'Здоровье полное'}[result.error]??'Лечение недоступно');
    this.updateStatus();return result;
  }
  packFieldMedgel(p){
    const result=packMedgel(p,{...this.position,zone:'surface',bag:gameState});
    this.message(result.error?({'no-power':'Нужно питание','not-ready':'Заряди медстанцию волокном','medgel-full':'В рюкзаке уже три инъектора','out-of-range':'Подойди к медстанции'}[result.error]??'Упаковка недоступна'):'Биогель упакован: K — использовать в походе');
    this.updateStatus();if(!result.error)this.saveProgress?.();return result;
  }
  useFieldMedgel(){
    const patient={zone:'surface',health:this.health,bag:gameState,medgelUntil:this.medgelUntil};
    const result=useMedgel(patient,this.game.loop.time);this.health=patient.health;this.medgelUntil=patient.medgelUntil;
    this.message(result.error?({'no-medgel':'Нет биогеля','full':'Здоровье полное','medgel-cooldown':'Подожди немного'}[result.error]??'Невозможно использовать'):'Биогель: +'+result.moved+' здоровья');
    this.updateStatus();if(!result.error)this.saveProgress?.();return result;
  }
  assembleRocketCore(){
    if(!this.atSurveyCore()){this.message('Подойди к ядру');return {error:'out-of-range'};}
    const result=assembleRocketModule(this.expedition.rocketModules??0,this.expedition.sample,gameState,{research:this.research,units:this.units});
    if(!result.error){this.expedition.rocketModules=(this.expedition.rocketModules??0)+result.moved;this.message('Выполнена ступень подготовки '+this.expedition.rocketModules+'/'+ROCKET_MODULES+(this.expedition.rocketModules===4?' · открыты привод жилы и грузовой терминал':''));this.saveProgress?.();}
    else this.message({'analyzer-required':'Сначала установи анализатор','full':'Наземная подготовка завершена','research-incomplete':'Сначала выполни технологические испытания','materials':'Не хватает материалов следующей ступени'}[result.error]??'Не удалось подтвердить ступень');
    this.updateStatus();return result;
  }

  inspectMachine(p){
    if(!this.units.includes(p)||!isInspectableBuilding(p))return;
    if(!this.near(p,INTERACT_RANGE)){this.message('Подойди ближе к постройке');return}
    this.openMachine(p);
  }

  message(text){
    this.notice=text;
    this.until=this.time.now+2000;
  }

  select(kind,force=false){
    if(kind==='cooler'&&!this.volumeMode)return;
    this.ghost?.view.destroy();
    this.ghost?.marker?.destroy();
    this.ghost?.portMarker?.destroy();
    this.ghost=null;
    this.mining=null;
    this.until=0;
    this.building=!force && this.building===kind?false:kind;
    if(this.building && !this.stock[kind]){
      this.building=false;
      this.message(kind==='relay'?'Сначала сними ядро клавишей X':'Нет в рюкзаке · I — собрать');
    }
    if(this.building){
      const p=this.ghost=unit(kind,0,0,this.dir,this.portLane);if(this.volumeMode)p.volumeGrid=true;
      this.portLane=p.portLane;
      createProp(this,p,false).disableInteractive().setDepth(19998).setVisible(false);
      p.powered=true;
      paintEquipment(p);
      p.marker.setVisible(false);
      p.portMarker?.setVisible(false);
    }
    this.grid.setVisible(Boolean(this.building||this.gridPreference));
    this.updateStatus();
  }

  targetUnit(){
    const pointer=this.input.activePointer;
    const pos=this.cameras.main.getWorldPoint(pointer.x,pointer.y);
    const cell=this.getCell(pointer);
    const over=this.units.filter(p=>{
      const v=p.view;
      return v.input.hitArea.contains((pos.x-v.x)/v.scaleX+v.displayOriginX,(pos.y-v.y)/v.scaleY+v.displayOriginY);
    });
    return over.sort((a,b)=>b.view.depth-a.view.depth)[0] ||
      (cell && this.units.find(p=>cell.x>=p.x&&cell.x<p.x+p.w&&cell.y>=p.y&&cell.y<p.y+p.h));
  }

  interact(key){
    if(this.openUnit){
      if(key==='Z'&&outputs.includes(this.openUnit.kind))rotateOutput(this.openUnit);
      else if(key==='C'&&machineResources(this.openUnit).length)take(this.openUnit);
      this.refreshPower();this.updateStatus();return;
    }
    if(key==='Z' && this.building){
      if(outputs.includes(this.building)){
        rotateOutput(this.ghost);
        this.dir=this.ghost.dir;this.portLane=this.ghost.portLane;
        paintEquipment(this.ghost);
      }else if(this.building==='crate'){
        this.dir=(this.dir+1)%4;this.select(this.building,true);
      }
      return;
    }
    const p=this.targetUnit();
    if(!p){this.message('Наведи курсор на постройку');return}
    if(Math.hypot(p.x+p.w/2-this.position.x,p.y+p.h/2-this.position.y)>BUILD_RANGE){
      this.message('Подойди ближе');return;
    }
    if(key==='Z' && outputs.includes(p.kind))rotateOutput(p);
    if(key==='V'){
      if(p.kind!=='furnace'||!depositResource(p,gameState,'ore',1)){this.message('Нужна руда и свободная плавильня');return}
    }
    if(key==='C'||key==='X'){
      if(key==='X'&&p.kind==='relay'&&this.phase==='wave'){this.message('Перенос ядра доступен между волнами');return}
      if(key==='X'&&!recoverCargoForDismantle(p,gameState)){this.message('Сначала освободи место для биогеля или перенеси его на склад');return}
      if(key==='C')take(p);
      if(key==='X'){
        (this.savedHp??={})[p.kind]??=[];
        this.savedHp[p.kind].push(p.hp);
        this.stock[p.kind]++;
        this.removeUnit(p);
        this.message(items[p.kind][0]+' в рюкзаке');
      }else this.message('Груз перенесён в рюкзак');
    }
    this.refreshPower();
    this.updateStatus();
  }

  removeUnit(p){
    if(this.openUnit===p)this.toggleBag(false);
    this.units.splice(this.units.indexOf(p),1);
    this.props.splice(this.props.indexOf(p),1);invalidatePropIndex(this.props);
    p.view.destroy();
    p.marker.destroy();
    p.portMarker?.destroy();
  }

  naturalTarget(pointer=this.input.activePointer){
    const pos=this.cameras.main.getWorldPoint(pointer.x,pointer.y);
    return this.props.filter(p=>naturalResources[p.kind] && p.view?.scene && pos.x>p.view.x-p.halfWidth && pos.x<p.view.x+p.halfWidth &&
      pos.y>p.top && pos.y<p.front).sort((a,b)=>b.front-a.front)[0];
  }

  surfaceOreTarget(pointer=this.input.activePointer){
    const c=this.getCell(pointer);return c?this.oreCells.find(p=>p.x===c.x&&p.y===c.y):null;
  }
  surfaceMiningTarget(pointer=this.input.activePointer){
    const natural=this.naturalTarget(pointer),ore=this.surfaceOreTarget(pointer);
    return natural??(ore&&ore.reserve>0&&this.near(ore)?ore:null);
  }
  near(p,range=MINE_RANGE){
    const dx=Phaser.Math.Clamp(this.position.x,p.x,p.x+p.w)-this.position.x;
    const dy=Phaser.Math.Clamp(this.position.y,p.y,p.y+p.h)-this.position.y;
    return Math.hypot(dx,dy)<=range;
  }

  damageNatural(p,time){
    if(!this.props.includes(p))return;
    p.hp--;recordRemoteProp(this.remoteWorld,p);
    p.flashUntil=time+120;
    const center=projectSurface(p.x+p.w/2,p.y+p.h/2);
    const color=p.kind==='tree'?0xa95d72:p.kind==='crystal'?0xc16e8a:0x9a8182;
    const count=p.hp<=0?12:5;
    for(let i=0;i<count;i++){
      const a=Math.random()*Math.PI*2,speed=12+Math.random()*42;
      this.debris.push({x:center.x,y:center.y-4,vx:Math.cos(a)*speed,vy:Math.sin(a)*speed*.55,z:5+Math.random()*15,color,start:time});
    }
    if(p.hp<=0){
      p.view?.destroy();
      this.props.splice(this.props.indexOf(p),1);invalidatePropIndex(this.props);
      gameState[naturalResources[p.kind].resource]+=2;
      this.updateStatus();
    }
  }

  updateOreViews(){
    for(const p of this.oreCells){
      const alpha=p.reserve<=0?0:Math.min(1,.38+p.reserve/48*.62);
      if(p.view?.scene&&p.view.alpha!==alpha)p.view.setAlpha(alpha);
    }
  }

  mine(continuing=null){
    if(this.mining||this.building||this.inBag)return;
    const aimed=this.pointerInGame?this.surfaceMiningTarget():null;
    const available=this.oreCells.filter(p=>p.reserve>0 && this.near(p) &&
      !this.units.some(u=>u.kind==='drill' && p.x>=u.x && p.x<u.x+u.w && p.y>=u.y && p.y<u.y+u.h));
    const distance=p=>Math.hypot(p.x+p.w/2-this.position.x,p.y+p.h/2-this.position.y);
    const fallback=this.props.filter(p=>naturalResources[p.kind]&&this.near(p)).sort((a,b)=>distance(a)-distance(b))[0];
    const p=continuing || (aimed && this.near(aimed)?aimed:available.sort((a,b)=>distance(a)-distance(b))[0]||fallback);
    if(p?.kind==='deposit'&&!available.includes(p))return;
    if(continuing && (!this.props.includes(p)||!this.near(p)||(p.kind==='deposit'&&!available.includes(p))))return;
    if(!p){this.message('Подойди к руде, камню или растению');return}
    const dx=p.x+p.w/2-this.position.x,dy=p.y+p.h/2-this.position.y;
    const dir=project(dx,dy),len=Math.hypot(dir.x,dir.y);
    this.facing=len?{x:dir.x/len,y:dir.y/len}:{x:0,y:1};
    this.mining={elapsed:1,target:p};
  }

  drawPlayer() {
    const pose=shotPose(this.facing,this.shotFacing,this.time.now,this.playerShotAt??-Infinity,this.weapon.cooldown,!this.equipped||Boolean(this.mining));
    placeActor(this.player, projectSurface(this.position.x, this.position.y),pose.facing,false, {
      recoil:pose.recoil,equipment:this.mining?'drill':this.equipped?'carbine':null,aiming:pose.aiming, mining: this.mining?.elapsed/gearMiningTime(this.gear,1100),gear:this.gear, moving: this.walking, moveFacing: this.facing, time: this.time.now,slope:surfaceGrade(this.position.x,this.position.y,this.facing.x,this.facing.y),
    });
  }

  updateSurfaceCamera(delta,moving){
    if(!this.surfaceCamera||!this.cameraAnchor)return;
    const frame=this.surfaceCamera.update(this.position,delta,moving);
    this.heightLens?.setPosition(this.position,delta,frame.reset);
    applyCameraFrame(this.surfaceCamera,this.cameras.main,this.cameraAnchor,frame);
  }
  update(time, delta) {
    if(this.volumePlanet)return this.volumePlanet.update(time,delta);
    if(this.journey.view)return this.journey.view.update(time,delta);
    updateOrbit(this,delta);
    surfaceExpeditionHUD(this,this.expedition.sample,'solo',caveMouth);updateSurfaceSurvey(this,time);paintFieldFinds(this,this.surfaceFinds);
    if(this.inBag&&!this.openUnit){this.advanceBase(time,delta);this.updateSurfaceCamera(delta,false);this.dust(time);return;}
    if(this.openUnit&&!this.near(this.openUnit,INTERACT_RANGE))this.toggleBag(false);
    const keys = this.keys;
    const direction = new Phaser.Math.Vector2(
      Number(keys.D.isDown || keys.RIGHT.isDown) - Number(keys.A.isDown || keys.LEFT.isDown),
      Number(keys.S.isDown || keys.DOWN.isDown) - Number(keys.W.isDown || keys.UP.isDown),
    );
    const moving = !this.inBag && direction.lengthSq() > 0;
    const { x, y } = this.position;
    let groundDirection=null;
    if (moving) {
      direction.normalize();
      this.facing = { x: direction.x, y: direction.y };
      groundDirection=surfaceDirection(x,y,direction.x,direction.y);
      if(this.journey.move(groundDirection,Math.min(delta,50),Boolean(this.building||this.inBag||this.mining)))return;
    }
    const walked = this.position.x !== x || this.position.y !== y;
    this.walking = walked;
    if(walked)this.mining=null;
    else if(this.mining){
      this.mining.elapsed+=delta;
      if(this.mining.elapsed>=gearMiningTime(this.gear,1100)){
        const target=this.mining.target;
        if(target.kind==='deposit')mineOre(target,gameState);
        else if(naturalResources[target.kind])this.damageNatural(target,time);
        surfaceNoise(this.ecology,.7);
        this.mining=null;
        if(keys.F.isDown)this.mine(target);
        this.updateStatus();
      }
    }
    prepareSurfacePassage(this);this.advanceBase(time,delta);
    const hazard=surfaceHazardHit(this.surfaceHazards,this.position,time,this.hazardHits);
    if(hazard){const {health,respawn}=damagePlayer(this.health,gearDamage(this.gear,hazard.damage));this.health=health;this.playerFlashUntil=time+200;this.mining=null;if(respawn)this.position=respawn;this.updateStatus();}
    paintSurfaceHazards(this,this.surfaceHazards,time);
    this.updateOreViews();
    const frame=Math.floor(time/33);
    if(frame!==this.frame){
      this.frame=frame;
      for(const p of this.units){
        p.frame=Math.floor(time/90);
        p.animTime=time;
        if(p.pulse)p.pulse--;
        paintEquipment(p);
      }
    }
    this.drawPlayer();
    const mineTarget=this.mining?.target;
    actorVfx(this,'player',this.position.x,this.position.y,walked,time,mineTarget?{x:mineTarget.x+(mineTarget.w??0)/2,y:mineTarget.y+(mineTarget.h??0)/2,kind:mineTarget.kind,material:mineTarget.kind==='deposit'?surfaceOreKey(mineTarget):undefined}:null);
    updateWorldVfx(this,time,delta);updateSurfaceCargoVisual(this,this.surfaceTransport,time);
    this.updateSurfaceCamera(delta,walked);
    if(this.openUnit&&Math.floor(time/150)!==this.lastMachineUI){
      this.lastMachineUI=Math.floor(time/150);this.refreshUI();
    }

    const view = this.cameras.main;
    view.setZoom(Phaser.Math.Linear(view.zoom, cameraRenderZoom(view,this.zoom), 1 - Math.exp(-delta / 165)));
    this.dust(time);
    this.drawCellPreview();
    updateCaveMouthLabel(this,caveMouth);
    for (const prop of this.props) {
      if(!prop.view?.scene||prop.kind==='deposit'||prop.kind==='belt')continue;
      updateSurfacePropOpacity(prop,this.player,delta,time<prop.flashUntil);
      prop.marker?.setAlpha(prop.view.alpha);
    }
  }

  drawCellPreview() {
    this.cellPreview.clear();
    const cell=this.getCell(this.input.activePointer),hoveredOre=this.pointerInGame&&cell?this.oreCells.find(o=>o.x===cell.x&&o.y===cell.y):null;
    const p=this.pointerInGame && this.targetUnit();
    let hint='';
    if(this.building){
      const reason=this.placementError(cell);
      hint=items[this.building][0]+' · '+(reason||'ЛКМ поставить')+((outputs.includes(this.building)||this.building==='crate')?' · Z повернуть':'');
      const ghost=this.ghost;
      ghost.view.setVisible(Boolean(cell && this.pointerInGame));
      ghost.marker.setVisible(ghost.view.visible);
      ghost.portMarker?.setVisible(ghost.view.visible);
      if(cell){
        const {x,y}=cell,{w,h}=ghost,center=projectSurface(x+w/2,y+h/2);
        ghost.x=x;ghost.y=y;
        if(ghost.kind==='belt'){ghost.inDir=beltInput(ghost,this.units);ghost.animTime=this.time.now;paintEquipment(ghost);}
        if(ghost.kind==='drill'){ghost.deposit=drillOre(ghost,this.oreCells);paintEquipment(ghost);}
        ghost.view.setPosition(center.x,center.y).setAlpha(.63).setTint(reason?0xff7575:0xbaffdf);
        ghost.marker.setPosition(center.x,center.y-(ghost.kind==='turret'?18:0)).setAlpha(.75);
        ghost.portMarker?.setPosition(center.x,center.y).setAlpha(reason?0.6:1);
        if(this.pointerInGame)this.cellPreview.lineStyle(2,reason?0xef8676:0x9bdabc).strokePoints(surfaceFootprint(x,y,w,h),true);
        if(this.pointerInGame&&outputs.includes(ghost.kind)){
          const out=outputCell(ghost);
          this.cellPreview.lineStyle(1,0xe9ba83,.7).strokePoints(surfaceFootprint(out.x,out.y,CELL,CELL),true);
        }
      }
    }else if(p){
      hint=items[p.kind][0]+' · '+(p.powered?'В сети':p.enabled?'Нет питания':'Отключено');
      if(isInspectableBuilding(p))hint+=this.near(p,INTERACT_RANGE)?' · T / ПКМ — открыть':' · Подойди ближе';
      if(p.kind==='crate')hint+=' · Заполнено '+totalCargo(p);
      if(p.kind==='drill')hint+=' · Буфер '+totalCargo(p)+'/8'+(p.deposit?.reserve>0?' · '+surfaceOreName(p.deposit)+' '+p.deposit.reserve:' · Жила истощена');
      else if(outputs.includes(p.kind)||p.kind==='crate')hint+=' · Буфер '+totalCargo(p);
      if(p.kind==='furnace')hint+=' · V загрузить';
      if(outputs.includes(p.kind))hint+=' · Выход '+outputArrow(p.dir)+(outputLanes(p)>1?' '+(p.portLane+1)+'/'+outputLanes(p):'');
      this.cellPreview.lineStyle(1,0xffcb97,.6).strokePoints(surfaceFootprint(p.x,p.y,p.w,p.h),true);
      if(outputs.includes(p.kind)){
        const out=outputCell(p);
        this.cellPreview.lineStyle(1,0xe9ba83,.7).strokePoints(surfaceFootprint(out.x,out.y,CELL,CELL),true);
      }
    }else if(this.pointerInGame && this.naturalTarget()){
      const natural=this.naturalTarget();
      const label={tree:'Растение',rock:'Камень',crystal:'Кристалл'}[natural.kind];
      hint=label+' · F — разобрать / ЛКМ — выстрелить';
    }else if(hoveredOre&&this.near(hoveredOre)){
      const ore=hoveredOre;hint=surfaceOreName(ore)+' · '+(ore.reserve>0?'F — добыть · запас '+ore.reserve:'Залежь истощена');
      this.cellPreview.lineStyle(1.6,0xc0ad8e,.6).strokePoints(surfaceFootprint(ore.x,ore.y,CELL,CELL),true);
    }else if(this.grid.visible&&cell&&this.pointerInGame){
      this.cellPreview.lineStyle(2,0xffcb97).strokePoints(surfaceFootprint(cell.x,cell.y,CELL,CELL),true);
    }else if(this.atSurveyCore() && this.expedition.sample.stage==='delivered'){
      hint='J — установить глубинный анализатор из найденного образца';
    }else if(this.atSurveyCore() && this.expedition.scanner<3 && gameState.metal>=2){
      hint='J — улучшить сканер · 4 кристалла + 2 слитка';
    }else hint='Q / E — камера · T — взаимодействие · Z — поворот выхода';
    const find=nearbyFieldFind(this.surfaceFinds,this.position);if(find&&!this.building)hint='T — собрать '+find.name;const cargoHint=surfaceCargoHint(this.surfaceTransport,this.position);if(cargoHint&&!this.building)hint=cargoHint.text;
    if(this.mining)hint=(this.mining.target.kind==='deposit'?'Добыча: '+surfaceOreName(this.mining.target):'Разбор препятствия')+' · '+Math.min(100,Math.floor(100*this.mining.elapsed/gearMiningTime(this.gear,MINE_DURATION)))+'%';
    if(this.grid.visible)hint+=' · Высота '+Math.round(terrainHeight((cell?.x??this.position.x)+ (cell?CELL/2:0),(cell?.y??this.position.y)+(cell?CELL/2:0)));
    if(this.time.now<this.until)hint=this.notice;
    const label=document.getElementById('hint');
    if(label.textContent!==hint)label.textContent=hint;
  }

  getCell(pointer) {
    const camera = this.cameras.main;
    const screen = camera.getWorldPoint(pointer.x, pointer.y);
    const world = unprojectSurface(screen.x, screen.y);
    const x = Math.floor(world.x / CELL) * CELL;
    const y = Math.floor(world.y / CELL) * CELL;
    if (x < 0 || y < 0 || x + CELL > WIDTH || y + CELL > HEIGHT) return null;
    return { x, y };
  }

  placementError(cell) {
    if (!cell) return 'Выбери клетку внутри карты';
    const { x, y } = cell;
    const {w,h,kind}=this.ghost;
    if(x+w>WIDTH||y+h>HEIGHT)return 'За границей';
    if(kind==='caveprobe')return 'Разворачивается только в пещере';
    if(kind==='dock'&&(this.expedition?.rocketModules??0)<DOCK_STAGE)return 'Нужна 4-я ступень наземной программы';
    if(kind==='freight'){
      if(this.units.some(p=>p.kind==='freight'))return 'Подъёмник уже установлен';
      const dx=Math.max(0,caveMouth.x-(x+w/2),(x+w/2)-caveMouth.x-caveMouth.w),dy=Math.max(0,caveMouth.y-(y+h/2),(y+h/2)-caveMouth.y-caveMouth.h);
      if(Math.hypot(dx,dy)>FREIGHT_MOUTH_RANGE)return 'Только рядом с входом в пещеру';
      if(freightBlocksEntrance(x,y,w,h,caveMouth))return 'Оставь подход к пещере свободным';
    }
    if(!isLevelFootprint(x,y,w,h,kind==='freight'?8:.25))return 'Нужна ровная площадка';
    if(Math.hypot(x+w/2-this.position.x,y+h/2-this.position.y)>BUILD_RANGE)return 'Слишком далеко';
    if(kind==='drill' && !drillOre({x,y,w,h},this.oreCells))return 'Буровая головка должна быть над рудой';
    if(somePropNear(this.props,x,y,x+w,y+h,p=>p.kind!=='deposit' && x<p.x+p.w && x+w>p.x && y<p.y+p.h && y+h>p.y))return 'Место занято';
    if(kind!=='belt' && !canStand(this.position.x,this.position.y,[{kind,x,y,w,h}]))return 'Отойди от клетки';
    return '';
  }

  updateStatus(){
    status.textContent=!this.hasCore()?'Поставь ядро · 7':this.phase==='prepare'?
      'Сектор '+this.expedition.sector+' · Исследуй пещеру':
      'Атака '+this.wave+' · '+(RAID_NAMES[this.ecology?.lastRaidKind]??'Фауна')+' · Врагов '+this.enemies.filter(isRaidEnemy).length;
    const elevation=Math.round(terrainHeight(this.position.x,this.position.y));
    const site=surfaceLocation(activeTerrain,this.position);
    status.textContent+=' · Высота '+(elevation>0?'+':'')+elevation;
    if(this.ecology)status.textContent+=` · Угроза ${this.threatLevel}/5${site?' · '+SITE_NAMES[site.kind]:''}`;
    this.refreshUI();
  }

  repair() {
    const candidates = this.units;
    const target = candidates.filter(p => Phaser.Math.Distance.Between(this.position.x, this.position.y, p.x + p.w / 2, p.y + p.h / 2) < 120)
      .sort((a, b) => Phaser.Math.Distance.Between(this.position.x, this.position.y, a.x + a.w / 2, a.y + a.h / 2) - Phaser.Math.Distance.Between(this.position.x, this.position.y, b.x + b.w / 2, b.y + b.h / 2))[0];
    if (!target) this.notice = 'Подойди к ядру, буру или турели для ремонта';
    else if ((target.kind === 'relay' ? gameState.coreHealth : target.hp) >= (target.kind === 'relay' ? 150 : target.maxHp)) this.notice = 'Постройка уже полностью исправна';
    else if (gameState.ore < 2) this.notice = 'Для ремонта нужно 2 реголита';
    else {
      gameState.ore -= 2;
      if (target.kind === 'relay') gameState.coreHealth = Math.min(150, gameState.coreHealth + 35);
      else target.hp = Math.min(target.maxHp, target.hp + 35);
      this.notice = 'Постройка отремонтирована на 35 HP';
    }
    this.message(this.notice);
    this.updateStatus();
  }

  startWave() {
    const raid=createRaid(this.ecology,{units:this.units,props:this.props,enemies:this.enemies,players:[this.position],wave:this.wave,manual:true});
    if(!raid.length){this.message('Атака уже идёт или нет места для существ');return;}
    this.wave++;this.phase='wave';
    this.enemies.push(...raid.map(enemy=>({...enemy,view:this.add.graphics()})));
    this.notice=(RAID_NAMES[this.ecology?.lastRaidKind]??'Существа')+' атакуют! Защити ядро';this.message(this.notice);this.updateStatus();
  }

  // Exactly one call per game frame, regardless of inventory or active zone.
  // Away from the surface tick the same systems, not their hidden rendering.
  advanceBase(time,delta,away=false){
    if(this.lastBaseFrame===time||this.phase==='lost'||this.phase==='won')return;
    this.lastBaseFrame=time;const dt=Math.min(delta,100);advanceSoloRemoteSurface(this,away);
    if(this.units.some(u=>u.kind==='battery')){const online=advanceEnergy(this.units,dt,this.powerOverride,this.research);if(online!==this.online)this.refreshPower();}
    if(this.hasCore()||this.powerOverride)tick(this.units,dt,this.oreCells,gameState,this.enemies,this.research);
    if(stepSurfaceTransport(this.units,this.surfaceTransport,dt,this.research).changed)this.saveProgress?.();
    advanceSoloCaveIndustry(this,dt);
    const players=away?[]:[this.position],{sleep,awake}=reconcileSurfaceFauna(this.ecology,{units:this.units,props:this.props,enemies:this.enemies,players});
    if(sleep.length){const gone=new Set(sleep);for(const e of sleep)e.view?.destroy();this.enemies=this.enemies.filter(e=>!gone.has(e));}
    this.enemies.push(...awake.map(e=>({...e,view:this.journey.trackSurface(this.add.graphics())})));advanceSoloRemoteSurface(this,away);
    const info=advanceSurfaceEcology(this.ecology,{units:this.units,props:this.props,enemies:this.enemies,
      players,dt,hasCore:this.hasCore(),wave:this.wave});
    this.threatLevel=info.level;this.nextWaveIn=info.nextWaveIn;
    this.enemies.push(...info.spawned.map(enemy=>({...enemy,view:this.journey.trackSurface(this.add.graphics())})));
    if(info.raidStarted){
      this.phase='wave';this.wave++;if(!away)this.message((RAID_NAMES[this.ecology?.lastRaidKind]??'Существа')+' атакуют! Защити ядро');
    }
    this.updateCombat(time,dt,away);
  }

  finish(result) {
    if(this.inBag)this.toggleBag(false);
    this.phase = result;
    this.enemies.forEach(enemy => enemy.view.destroy());
    this.enemies = [];
    this.notice = result === 'won' ? 'Победа! Все три волны отражены.' : 'Ядро уничтожено. Попробуй ещё раз.';
    this.updateStatus();
    const panel = document.getElementById('game-result');
    document.getElementById('result-text').textContent = this.notice;
    panel.hidden = false;
    this.scene.pause();
  }

  firePlayer(pointer) {
    const now = this.time.now;
    if(!this.equipped){this.message('H — экипировать карабин');return}
    if (this.phase === 'won' || this.phase === 'lost' || now < this.nextShot) return;
    const weapon = this.weapon;
    this.nextShot = now + weapon.cooldown;
    const target=this.cameras.main.getWorldPoint(pointer.x,pointer.y);
    const candidates=[...this.enemies,...this.props.filter(p=>naturalResources[p.kind])];
    const {round,facing}=worldShot(this.position,worldAim(target),candidates,weapon,now);
    this.playerShotAt=now;
    this.shotFacing=facing;
    if(!this.walking)this.facing=facing;
    this.rounds.push(round);
    surfaceNoise(this.ecology,.4);
  }

  damageEnemy(enemy,time,source){
    if(damageCreature(enemy,time)){
      enemy.view.destroy();this.enemies.splice(this.enemies.indexOf(enemy),1);
      if(source==='player')for(const [key,n] of Object.entries(surfaceLoot(enemy)))gameState[key]=(gameState[key]??0)+n;
    }
  }

  updateCombat(time,delta,away=false) {
    this.effects.clear();
    const resolve=(enemy,hitTime,round)=>{
      if(this.enemies.includes(enemy))this.damageEnemy(enemy,hitTime,round?.source);
      else if(naturalResources[enemy.kind])this.damageNatural(enemy,hitTime);
    };
    if(away)advanceRounds(this.rounds,time,resolve);else drawRounds(this.effects,this.rounds,time,resolve);
    this.debris=this.debris.filter(p=>time-p.start<440);
    if(!away){
    const brush=new PixelBrush(this.effects);
    for(const p of this.debris){
      const t=(time-p.start)/1000;
      const z=Math.max(0,p.z+38*t-170*t*t);
      brush.fillStyle(p.color,1-t/.45).fillRect(p.x+p.vx*t,p.y+p.vy*t-z,3.2,3.2);
    }
    for (const prop of this.props) {
      if (!items[prop.kind]) continue;
      const hp = prop.kind === 'relay' ? gameState.coreHealth : prop.hp;
      const max = prop.kind === 'relay' ? 150 : prop.maxHp;
      if (hp >= max) continue;
      const center = projectSurface(prop.x + prop.w / 2, prop.y + prop.h / 2);
      const y = prop.top - 11;
      this.effects.fillStyle(0x171b1a, 0.9).fillRect(center.x - 22, y, 44, 5);
      this.effects.fillStyle(0x94d5aa).fillRect(center.x - 22, y, 44 * Math.max(0, hp) / max, 5);
    }
    }
    const player=away?null:{...this.position,mining:this.mining,aimUntil:this.nextShot};
    for(const enemy of [...this.enemies]){
      const {dx,dy,moving,attack}=(enemy.kind?stepSurfaceEnemy:stepEnemy)(enemy,player,this.units,this.props,time,delta,this.enemies);
      Object.assign(enemy,{dx,dy,moving});
      if(attack?.player&&player){
        const {health,respawn}=damagePlayer(this.health,gearDamage(this.gear,attack.damage??10));
        this.health=health;this.playerFlashUntil=time+200;
        if(respawn){this.position=respawn;this.mining=null;this.notice='Вы очнулись на базе';}
      }else if(attack?.building){
        const result=damageBuilding(attack.building,gameState,time,attack.damage??10);
        if(result==='lost'){this.finish('lost');return;}
        if(result==='destroyed'){this.removeUnit(attack.building);this.refreshPower();this.notice='Постройка уничтожена';}
      }
      if(!away){
        const point=projectSurface(enemy.x,enemy.y);
        renderSurfaceCreature(enemy.view,point,enemy,time);
        if(enemy.view.visible){
          drawSurfaceTell(this.effects,enemy,time);
          const max=enemy.maxHealth??3;
          if(enemy.health<max){
            this.effects.fillStyle(0x321f20).fillRect(point.x-10,point.y-27,20,2);
            this.effects.fillStyle(0xe4ae78).fillRect(point.x-10,point.y-27,20*Math.max(0,enemy.health)/max,2);
          }
        }
      }
    }
    if(!away)this.player.setAlpha(time<(this.playerFlashUntil||0) ? .45 : 1);
    for(const prop of this.units.filter(p=>p.powered&&p.kind==='turret')){
      const enemy=turretTarget(prop,this.enemies);if(!enemy)continue;
      const {angle,round}=fireTurret(prop,enemy,time);
      if(!away)paintEquipment(prop,angle);
      if(round)this.rounds.push(away?{...round,hiddenDuringCave:true}:round);
    }
    if(this.phase==='wave'&&!this.enemies.some(isRaidEnemy)){
      this.phase='prepare';this.notice='Атака отражена. База в безопасности';
      if(!away)this.message(this.notice);
    }
    if (!away&&Math.floor(time / 500) !== this.lastStatusTick) {
      this.lastStatusTick = Math.floor(time / 500);
      this.updateStatus();
    }
  }

}

setupFogToggle();
const game=new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  transparent:volumeWorldRequested(),
  pixelArt: true,
  scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
  scene: new URLSearchParams(location.search).has('coop')&&!volumeWorldRequested() ? [Coop] : [Planet, Facility],
});
if(!volumeWorldRequested())setupGraphicsFinish(game);

if(new URLSearchParams(location.search).get('perf')!=='off'){
  const meter=document.createElement('output');
  meter.id='fps-meter';meter.textContent='FPS: ...';
  meter.style.cssText='position:fixed;bottom:8px;right:10px;background:#171421df;color:#abe0d5;font:12px monospace;padding:6px;pointer-events:none;z-index:50';
  document.body.append(meter);
  const frames=[];
  let previous=null;
  game.events.on('postrender',()=>{
    const now=performance.now();
    if(document.hidden){previous=null;frames.length=0;return;}
    if(previous!==null)frames.push(now-previous);
    previous=now;
    if(frames.length===60){
      const f=summarizeFrames(frames);
      meter.textContent=Math.round(f.fps)+' FPS · median '+f.median.toFixed(1)+' ms · p95 '+f.p95.toFixed(1)+' ms';
      meter.title='p99 '+f.p99.toFixed(1)+' ms · '+f.slow+' / '+f.frames+' frames >25 ms';
      frames.length=0;
    }
  });
}
