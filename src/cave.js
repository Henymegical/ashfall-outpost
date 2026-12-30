import {updateUndergroundSeams,disposeUndergroundSeams} from './underground-seams-visual.js';
import {bindAnnexArt} from './cave-annex-visual.js';
import {annexProfile,annexVisible} from '../shared/simulation/cave-annexes.js';
import {initCaveSurvey,updateCaveSurvey,hideCaveSurvey} from './cave-survey.js';
import {placeCaveCable,removeCaveCable,deployCaveProbe,takeCaveProbe,upgradeCaveProbe,upgradeCaveProbeFollow,takeCaveCarrier} from '../shared/simulation/cave-industry.js';
import {updateCaveIndustryVisual,hideCaveIndustry} from './cave-industry-visual.js';
import {updateCaveHud,hideCaveHud} from './cave-hud.js';
import {caveWalkPassage,PASSAGE_COOLDOWN} from '../shared/simulation/passage.js';
import {freightStation,loadFreight} from '../shared/simulation/freight.js';
import {updateCaveFreight,hideCaveFreight} from './cave-freight.js';
import {materialNames,describeMaterials} from '../shared/simulation/materials.js';
import {prepareCaveExcavation} from './cave-excavation-worker-client.js';
import {pocketAccessible} from '../shared/simulation/cave-events.js';
import {mineableTime,rewardExcavation,excavationOpen,caveMineTarget,caveMiningAim,wallMineCandidate} from '../shared/simulation/cave-excavation.js';
import {caveExcavationMap} from './cave-excavation-visual.js';
import {gearDamage,gearMiningTime,gearCrystalYield,gearSummary} from '../shared/simulation/expedition-gear.js';
import {roomEvents,nearbyRoomEvent,claimRoomEvent,roomEventHint,roomEventFeedback,roomEventLocked,stepRoomTrial} from '../shared/simulation/cave-events.js';
import {paintRoomEvents,paintTrialPulse} from './cave-event-visual.js';
import {useMedgel} from '../shared/simulation/base-services.js';
import {baseRadio,defenseTelemetry} from './expedition-alert.js';
import {caveArrival,chooseCavePassage,shaftSite,crystalYield,sectorTitle,caveStratum} from '../shared/simulation/cave-sector.js';
import {selectCaveProgress,migrateCaveProgress} from './expedition-progress.js';
import {paintCaveShaft} from './expedition-visual.js';
import {sampleSite,claimSample,finishSampleTrip,scannerBonus,technologyOpen,SAMPLE_RANGE} from '../shared/simulation/expedition.js';
import {paintExpeditionSample,sampleHint,hideExpeditionHUD} from './expedition-visual.js';
import {actorVfx,updateWorldVfx} from './world-vfx.js';
import {caveGarden} from './cave-garden.js';
import {createCaveLair} from './cave-lair.js';
import {isPrimaryPress,shotPose} from './fire-input.js';
import {enableHeightLens,cameraRenderZoom} from './height-lens.js';
import {projectShot,worldAim,worldShot} from '../shared/simulation/shot.js';
import {bindOrbit,updateOrbit} from './orbit-view.js';
import {SurfaceCameraRig,applyCameraFrame} from './surface-camera.js';
import {caveDirection,caveWorldGrade} from '../shared/simulation/cave-relief.js';
import {caveCanStand,createCaveCreature,stepCaveCreature,caveBurstHits,caveContactHits,canEnterSurfaceCave,caveMouthDistance} from '../shared/simulation/cave.js';
import {caveCreatureSpawns,caveCreatureReward,caveCreatureStatus,isCaveBoss,caveCreatureProfile,caveCreatureShotDamage,caveCreatureMembrane} from '../shared/simulation/cave-creatures.js';
import Phaser from 'phaser';
import { PixelBrush } from './pixel-brush.js';
import {terrainMaterialColor} from './terrain-visual.js';
import { paintCaveMaterial, createCaveWalls, refreshExcavatedWalls, updateCaveOcclusion } from './cave-visual.js';
import {caveActorVisible,createCaveExit,updateCaveEnvironment,createVentLight,drawCaveVent,drawCaveAttack,drawCaveSpore,addCaveCreatureDeath,drawCaveCreatureDeaths} from './cave-effects.js';
import { surveyCave, TILE as tile, centerOf } from './cave-layout.js';
import { driftingDust, lightPool, fitGroundLight } from './atmosphere.js';
import { drawRounds, carbine } from './projectiles.js';
import { project, unproject, cameraSettings } from './projection.js';
import {CAVE_MOUTH,CAVE_ENTRY,projectSurface} from '../shared/simulation/terrain.js';
import { caveCreaturePose } from './creature-motion.js';
import { createProp, placeActor } from './primitives.js';
import { gameState, randomSource, moveActor, SPAWN } from './world.js';

export {CAVE_MOUTH as caveMouth,CAVE_ENTRY as caveEntry};

const mineRange = 56;
const mineDuration = 1100;
const dist = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);

export function drawCaveMouth(scene,prop){
  const cx=prop.x+prop.w/2,cy=prop.y+prop.h/2;
  const view=scene.add.graphics().setDepth(-.75).setName('cave-mouth');
  // Asymmetric natural fissure, entirely in the existing cave-mouth collider.
  // Every stone point is fixed to terrain, so the opening turns as ground does.
  const ring=[[-28,-5],[-24,-12],[-13,-16],[-4,-13],[9,-16],[21,-10],[28,-2],[23,7],[12,13],[1,15],[-12,12],[-23,8]];
  const redraw=()=>{
    const foot=projectSurface(cx,cy),g=new PixelBrush(view.clear().setPosition(foot.x,foot.y));
    const point=(x,y,drop=0)=>{const p=projectSurface(cx+x,cy+y);return {x:p.x-foot.x,y:p.y-foot.y+drop};};
    const outer=ring.map(([x,y])=>point(x,y));
    const inner=ring.map(([x,y],i)=>point(x*(.63+(i%3)*.035)-1,y*.61+1,2.5));
    const deep=ring.map(([x,y])=>point(x*.53-1,y*.49+1,5));
    g.fillStyle(terrainMaterialColor(cx,cy,-20)).fillPoints(outer,true);
    for(let i=0;i<ring.length;i++){
      const j=(i+1)%ring.length,mx=(ring[i][0]+ring[j][0])/2,my=(ring[i][1]+ring[j][1])/2;
      const shade=-4+(-mx*.31-my*.42)+((i*17)%9-4);
      g.fillStyle(terrainMaterialColor(cx+mx,cy+my,shade)).fillPoints([outer[i],outer[j],inner[j],inner[i]],true);
      if(i%3!==1){g.lineStyle(1.6,terrainMaterialColor(cx+mx,cy+my,shade+12),.65).lineBetween(outer[i].x,outer[i].y,outer[j].x,outer[j].y);}
    }
    g.fillStyle(0x171820).fillPoints(inner,true);
    g.fillStyle(0x10121a).fillPoints(deep,true);
    // Broken ledges, not a human-built rim, with one tiny mineral streak.
    for(const [x,y,dx,dy] of [[-25,0,-5,2],[-12,-16,-4,-3],[17,-12,4,-3],[23,6,5,2],[-15,12,-4,3]]){
      const a=point(x,y),b=point(x+dx,y+dy);
      g.lineStyle(1.6,terrainMaterialColor(cx+x,cy+y,-17),.7).lineBetween(a.x,a.y,b.x,b.y);
    }
    const a=point(-20,-8),b=point(-17,-10);
    g.lineStyle(1.6,0x697d78,.5).lineBetween(a.x,a.y,b.x,b.y);
    prop.halfWidth=Math.max(...outer.map(p=>Math.abs(p.x)))+2;
    prop.front=foot.y+Math.max(...outer.map(p=>p.y));prop.top=foot.y+Math.min(...outer.map(p=>p.y));
    return foot;
  };
  Object.assign(prop,{view,redrawMouth:redraw});redraw();
}

export function updateCaveMouthLabel(scene,mouth=CAVE_MOUTH){
  const label=scene.caveLabel,position=scene.motion?.position??scene.position;
  if(!label||!position)return;
  const near=canEnterSurfaceCave(position,mouth),center=projectSurface(mouth.x+mouth.w/2,mouth.y+mouth.h/2);
  label.setVisible(caveMouthDistance(position,mouth)<275);
  const foot=projectSurface(position.x,position.y);
  // Position the hint away from the approaching character's silhouette.
  // Small hysteresis avoids jumping labels when approaching from the side.
  if(!near)label.caveBelow=false;
  else if(foot.y<center.y-8)label.caveBelow=true;
  else if(foot.y>center.y+12)label.caveBelow=false;
  const title=near?'[T] Войти в пещеру':'Пещера';
  if(label.text!==title)label.setText(title);
  label.setPosition(center.x,center.y+(label.caveBelow?25:-25));
}

export class Cave extends Phaser.Scene {
  constructor() {
    super('Cave');
  }

  create({ depleted, expedition,sector=1,arrival='down',arrivalPosition=null }) {
    hideExpeditionHUD();hideCaveFreight();hideCaveHud();hideCaveIndustry();hideCaveSurvey(this);this.freightLanding=null;this.industryVisual=null;this.industryTarget=null;
    this.events.once('shutdown',()=>{hideCaveFreight();hideCaveHud();hideCaveIndustry();disposeUndergroundSeams(this);});initCaveSurvey(this);
    this.viewAngle=undefined;
    this.expedition = expedition;
    this.base = this.scene.get('Planet');
    const progress=selectCaveProgress(this.base,sector);this.industry=progress.industry;
    this.layout = surveyCave(sector);
    migrateCaveProgress(progress,this.layout);
    this.sampleVisual=null;this.shaftVisual=null;this.roomEventViews=null;this.roomEventMarkers=[];this.roomEventNoticeAt=-Infinity;
    this.lastMapKey='';
    this.enemies = [];
    this.vents = [];
    this.rounds = [];
    this.spores = [];
    this.nextShot = 0;
    this.playerShotAt=-Infinity;
    this.shotFacing=null;
    this.hurtUntil = 0;
    this.returning = false;this.portalCooldownUntil=this.game.loop.time+PASSAGE_COOLDOWN;
    this.health = this.base.health;
    this.time.addEvent({delay:5000,loop:true,callback:()=>this.base.saveProgress?.()});
    this.effects = this.add.graphics().setDepth(19500);
    this.radar = this.add.graphics().setScrollFactor(0).setDepth(20000);
    const firePress=p=>{if(isPrimaryPress(p))this.fire(p);};
    this.input.on('pointerdown',firePress);
    this.events.once('shutdown',()=>this.input.off('pointerdown',firePress));
    this.depleted = progress.depleted??depleted;
    excavationOpen(this.layout,this.depleted);
    this.dust = driftingDust(this,true);
    this.position = arrivalPosition&&this.layout.open(arrivalPosition.x,arrivalPosition.y)?{...arrivalPosition}:caveArrival(this.layout,arrival==='up');
    this.facing = { x: 0, y: 1 };
    this.mining = null;
    this.mineIntentUntil=-Infinity;
    this.lastMinedAt = -Infinity;
    this.lastEncounterRewardAt=-Infinity;this.lastEncounterReward=0;
    this.veins = [];
    this.drawTerrain();
    if(!arrivalPosition||!caveCanStand(this.layout,this.veins,this.position.x,this.position.y))this.position=caveArrival(this.layout,arrival==='up',[],(x,y)=>caveCanStand(this.layout,this.veins,x,y));

    this.player = this.add.graphics();
    const foot = this.layout.relief.project(this.position.x, this.position.y);
    placeActor(this.player, foot, this.facing, false, { equipment: null });
    this.surfaceCamera=new SurfaceCameraRig(this.layout.relief);
    const frame=this.surfaceCamera.reset(this.position);
    this.cameraAnchor=this.add.zone(frame.x,frame.y,1,1);
    this.cameras.main.setBackgroundColor(caveStratum(sector).background).centerOn(frame.x,frame.y).startFollow(this.cameraAnchor,false,1,1);
    this.zoom = this.base.zoom ?? 1.5;
    this.heightLens=enableHeightLens(this,this.cameras.main,this.position,this.layout.relief);
    this.cameras.main.setZoom(cameraRenderZoom(this.cameras.main,this.zoom));
    this.input.on('wheel', (_pointer, _objects, _dx, dy) => {
      if (dy) this.zoom = Phaser.Math.Clamp(this.zoom - Math.sign(dy) * 0.12, 0.75, 1.65);
    });

    this.prompt = this.add.text(16, 16, '', {
      fontFamily: 'monospace', fontSize: '15px', color: '#d9efed',
      backgroundColor: '#171824', padding: { x: 9, y: 7 },
    }).setScrollFactor(0).setDepth(20001).setVisible(false);
    this.keys = this.input.keyboard.addKeys('W,A,S,D,UP,LEFT,DOWN,RIGHT,T,F,K');
    // Remember short taps that can occur entirely between two rendered frames.
    // One-shot actions must survive a complete press/release between frames.
    // Movement remains held-state based; cave F still starts exactly one vein.
    this.caveKeyPresses=new Set();const handlers={};
    for(const key of ['T','F','K']){
      handlers[key]=(_,event)=>{if(!event.repeat&&this.sys.isActive()&&!event.target?.closest?.('input,textarea,[contenteditable=true]'))this.caveKeyPresses.add(key);};
      this.keys[key].on('down',handlers[key]);
    }
    this.events.once('shutdown',()=>{for(const key of Object.keys(handlers))this.keys[key].off('down',handlers[key]);this.caveKeyPresses.clear();});
    bindOrbit(this);
    this.input.keyboard.addCapture(['UP', 'LEFT', 'DOWN', 'RIGHT']);
  }

  drawTerrain() {
    const map = this.layout.grid;
    const isFloor = (x,y) => Boolean(map[y]?.[x] && map[y][x] !== '#');
    const random = randomSource(5409+this.layout.rooms.reduce((n,r)=>n*31+r.x+r.y,0));
    const pocketCells=new Set((this.layout.pockets??[]).flatMap(p=>p.cells));
    this.caveVfx={fungi:[],vents:[],crystals:[],exit:null};this.caveDeaths=[];
    this.caveDecor=[];this.caveDecorSort=null;
    const visibleMap=caveExcavationMap(this.layout);
    paintCaveMaterial(this,visibleMap,tile);
    createCaveWalls(this,null,visibleMap,tile);
    for (const [row, line] of map.entries()) {
      for (let column = 0; column < line.length; column++) {
        if (!isFloor(column, row)) continue;
        const x = column * tile;
        const y = row * tile;
        const id = row * line.length + column;
        if(line[column]==='.')caveGarden(this,x+32,y+32,pocketCells.has(id)||this.layout.annexes?.some(a=>a.cells.includes(id))?randomSource(id*139+this.layout.sector):random);
        const pos = centerOf(column,row);
        if(line[column]==='h') {
          const vent={...pos,offset:id*37};this.vents.push(vent);this.caveVfx.vents.push(createVentLight(this,vent));
        }
        if(line[column]==='d')continue;
        if (line[column] !== 'c' || this.depleted.has(id)) continue;
        const center = { x: x + tile / 2, y: y + tile / 2 };const sealed=this.layout.pockets?.some(p=>p.gateId===id);
        const point = this.layout.relief.project(center.x,center.y);
        const glow = lightPool(this,point.x,point.y,sealed?42:126,sealed?26:73,sealed?0xccb27c:0x65bcb9,sealed?.13:.48,-9,'field');
        const source=lightPool(this,point.x,point.y-18,24,23,sealed?0xebc99e:0x97e2d5,.20,10000+point.y+15.05,'source');
        const vein = { x: center.x - 16, y: center.y - 16, w: 32, h: 32, kind: sealed?'rock':'crystal' };
        createProp(this, vein);vein.view.once('destroy',()=>{if(source.scene)source.destroy();});
        glow.lightRefresh=()=>{const p=this.layout.relief.project(center.x,center.y);glow.setPosition(p.x,p.y);fitGroundLight(glow,center.x,center.y,sealed?42:126,this.layout.relief.height);};
        source.lightRefresh=()=>{const p=this.layout.relief.project(center.x,center.y);source.setPosition(p.x,p.y-18).setDepth(10000+p.y+15.05);};
        vein.view.orbitAnchor=()=>{
          const p=this.layout.relief.project(center.x,center.y);
          vein.view.setPosition(p.x,p.y).setDepth(10000+p.y+15);
          if(glow.visible)glow.lightRefresh();if(source.visible)source.lightRefresh();
        };
        vein.view.orbitAnchor();bindAnnexArt(this,vein.view,center,[glow,source]);
        this.veins.push({ id, center, sealed, view: vein.view, glow,source });
        this.caveVfx.crystals.push({view:vein.view,glow,source,phase:id*.618});
      }
    }
    const sector=this.layout.sector??this.expedition.sector??this.caveSector??1;
    const spawns=caveCreatureSpawns(this.layout,sector);
    this.wardenSite=spawns.find(isCaveBoss)??null;
    createCaveLair(this,this.wardenSite);
    for(const {home,id,species} of spawns){
      if(this.expedition.kills.has(id))continue;
      this.enemies.push({...createCaveCreature(home,id,species,sector),view:this.add.graphics()});
    }
    this.caveVfx.exit=createCaveExit(this,this.layout.exit);
  }

  leave(rescue) {
    if(this.returning)return;
    this.returning=true;
    const report=rescue?'Аварийный выход из пещеры':'Возвращение на поверхность';
    this.base.health=rescue?55:Math.min(100,this.health+25);
    if(rescue)this.base.position={...SPAWN};
    this.base.zoom=this.zoom;this.base.portalCooldownUntil=this.game.loop.time+PASSAGE_COOLDOWN;
    selectCaveProgress(this.base,1);
    const delivered=finishSampleTrip(this.expedition.sample,'solo',!rescue);
    this.base.caveReport=delivered?(rescue?'Образец потерян. Его можно забрать снова.':'Образец доставлен. J рядом с ядром — установить анализатор.'):report;
    this.scene.stop();
    this.scene.resume('Planet');
  }

  fire(pointer) {
    const time=this.time.now;
    if(this.returning || time<this.nextShot)return;
    this.nextShot=time+carbine.cooldown;
    this.mining=null;
    const aim=this.cameras.main.getWorldPoint(pointer.x,pointer.y);
    const {round}=worldShot(this.position,worldAim(aim,this.layout),this.enemies,carbine,time,this.layout);
    const facing=projectShot(round,this.layout);
    this.facing=facing;
    this.shotFacing=facing;
    this.playerShotAt=time;
    round.caveDamage=round.enemy?caveCreatureShotDamage(round.enemy,time):1;
    this.rounds.push(round);
  }

  hurt(time,amount) {
    if(time<this.hurtUntil || this.returning)return;
    this.hurtUntil=time+950;
    this.health=Math.max(0,this.health-gearDamage(this.base.gear,amount));
    this.base.health=Math.max(1,this.health);
    this.mining=null;
    this.cameras.main.flash(130,100,34,40);
    if(!this.health)this.leave(true);
  }

  wildlife(time,dt) {
    drawCaveCreatureDeaths(this.effects,this,this.layout,time);
    drawRounds(this.effects,this.rounds,time,(enemy,hitTime,round)=>{
      if(!this.enemies.includes(enemy))return;
      enemy.flash=time+180;
      enemy.hp-=round?.caveDamage??1;if(enemy.hp>0)return;
      this.expedition.kills.add(enemy.id);
      addCaveCreatureDeath(this,enemy,time);
      const reward=caveCreatureReward(enemy);gameState.membrane+=caveCreatureMembrane(enemy);
      if(reward){gameState.crystal+=reward;this.lastEncounterName=caveCreatureProfile(enemy).name;this.lastEncounterReward=reward;this.lastEncounterRewardAt=time;this.base.saveProgress?.();}
      enemy.view.destroy();
      this.enemies=this.enemies.filter(e=>e!==enemy);
    });
    updateCaveEnvironment(this,time);
    for(const vent of this.vents){
      if(!annexVisible(this.layout,vent))continue;
      const state=drawCaveVent(this.effects,vent,time,this.layout,true);
      if(state.hot&&dist(vent,this.position)<42)this.hurt(time,12);
      if(this.returning)return;
    }
    for(const e of this.enemies){
      if(!annexVisible(this.layout,e)){e.view.setVisible(false);continue;}
      const event=stepCaveCreature(this.layout,this.veins,e,this.position,time,dt*1000);
      if(event.spore)this.spores.push(event.spore,...event.spores);
      if(event.contact&&caveContactHits(this.layout,event.contact,this.position))this.hurt(time,event.contact.damage);
      if(event.burst&&caveBurstHits(this.layout,event.burst,this.position))this.hurt(time,event.burst.damage);
      if(this.returning)return;
      const p=this.layout.relief.project(e.x,e.y);
      const pose=caveCreaturePose(e.view,e,time,time);
      if(caveActorVisible(this,e.view,p,isCaveBoss(e)?220:120)){
        placeActor(e.view,p,null,time<e.flash,pose);
        if(e.charge||e.chargeImpactAt>time)drawCaveAttack(this.effects,this.layout,e,time,'charge');
        if(e.windup)drawCaveAttack(this.effects,this.layout,e,time,'spore');
        if(e.species!=='spindle'&&(e.pulseAt||e.pulseFlashAt>time))drawCaveAttack(this.effects,this.layout,e,time,'pulse');
      }
      if(e.species==='spindle'&&(e.pulseAt||e.pulseFlashAt>time))drawCaveAttack(this.effects,this.layout,e,time,'pulse');
    }
    this.spores=this.spores.filter(spore=>{
      spore.x+=spore.dx*225*dt;
      spore.y+=spore.dy*225*dt;
      if(time>spore.until || !this.layout.open(spore.x,spore.y,3))return false;
      if(dist(spore,this.position)<19){this.hurt(time,spore.damage??13);return false;}
      drawCaveSpore(this.effects,spore,time,this.layout);
      return true;
    });
  }

  drawMap() {
    const col=Math.floor(this.position.x/tile),row=Math.floor(this.position.y/tile);
    const wardenAlive=(this.snapshot?.cave?.enemies??this.enemies).some(isCaveBoss);
    const key=[col,row,this.scale.width,this.expedition.scanner,this.expedition.sample?.stage,cameraSettings?.yaw,wardenAlive,this.layout.dug?.size,...(this.roomEventMarkers??[]).map(e=>`${e.id}/${e.claimed}/${roomEventLocked(e,this.snapshot?.cave?.enemies??this.enemies)}`)].join(':');
    if(key===this.lastMapKey)return;
    this.lastMapKey=key;
    const map=caveExcavationMap(this.layout);
    const radar=this.radar.clear();
    const left=this.scale.width-148,top=48;
    const origin=project(54,42);
    const offsetX=68-origin.x,offsetY=10-origin.y;
    radar.fillStyle(0x15141d,.9).fillRect(left-4,top-39,144,99);
    const range=4.5+this.expedition.scanner*1.5+scannerBonus(this.expedition.sample)*1.5;
    const site=this.layout.sector===1?sampleSite(this.layout):null,shaft=shaftSite(this.layout);
    for(let y=0;y<map.length;y++)for(let x=0;x<map[y].length;x++){
      if(map[y][x]==='#')continue;
      const id=y*map[y].length+x;
      const closed=(this.layout.pockets??[]).some(p=>p.cells.includes(id)&&!pocketAccessible(this.layout,p,this.snapshot?.cave?.veins??this.veins));if(closed)continue;
      if(Math.hypot(col-x,row-y)<range)this.expedition.visited.add(id);
      if(!this.expedition.visited.has(id))continue;
      const cell=map[y][x];
      let color=0x465059;
      if(cell==='e')color=0xffbc78;
      if(this.layout.pockets?.some(p=>p.gateId===id&&(this.snapshot?.cave?.veins??this.veins).some(v=>v.id===id)))color=0xb99c73;
      const den=this.wardenSite?.home;
      if(den&&Math.floor(den.x/tile)===x&&Math.floor(den.y/tile)===y)color=wardenAlive?(this.wardenSite.species==='crusher'?0xe38b69:0xe9a47e):0x56766c;
      if(site?.id===id&&this.expedition.sample?.stage==='available')color=0xffd18c;
      const event=(this.roomEventMarkers??[]).find(e=>Math.floor(e.x/tile)===x&&Math.floor(e.y/tile)===y);
      if(event)color=event.claimed?0x5c6166:roomEventLocked(event,this.snapshot?.cave?.enemies??this.enemies)?0xa47770:event.color;
      if(shaft?.id===id)color=technologyOpen(this.expedition.sample)?0x8de4da:0x9f846f;
      const p=project(x*3,y*3);
      radar.fillStyle(color).fillRect(left+offsetX+p.x,top+offsetY+p.y,3,3);
    }
    const here=project(col*3,row*3);
    radar.fillStyle(0xbaffef).fillRect(left+offsetX+here.x-1,top+offsetY+here.y-1,5,5);
  }

  update(time, delta) {
    updateOrbit(this,delta);
    if(this.returning)return;
    const camera=this.cameras.main;
    camera.setZoom(Phaser.Math.Linear(camera.zoom,cameraRenderZoom(camera,this.zoom),1-Math.exp(-delta/165)));
    const inverseZoom=cameraRenderZoom(camera,1)/camera.zoom;
    const centerX=camera.width/2, centerY=camera.height/2;
    this.prompt.setScale(inverseZoom).setPosition(
      centerX+(16-centerX)*inverseZoom,
      centerY+(16-centerY)*inverseZoom,
    );
    this.radar.setScale(inverseZoom).setPosition(
      centerX*(1-inverseZoom),centerY*(1-inverseZoom),
    );
    this.base.advanceBase(time,delta,true);
    if(this.base.phase==='lost'){this.returning=true;this.scene.stop();return;}
    const k = this.keys;
    if(this.caveKeyPresses.delete('K')){
      const patient={zone:'cave',health:this.health,bag:gameState,medgelUntil:this.base.medgelUntil};
      const result=useMedgel(patient,this.game.loop.time);this.health=patient.health;this.base.health=this.health;this.base.medgelUntil=patient.medgelUntil;
      this.medgelNotice=result.error?({'no-medgel':'Нет биогеля','full':'Здоровье полное','medgel-cooldown':'Инъектор перезаряжается'}[result.error]??'Недоступно'):'Биогель: +'+result.moved+' здоровья';this.medgelNoticeAt=time;if(!result.error)this.base.saveProgress?.();
    }
    const direction = new Phaser.Math.Vector2(
      Number(k.D.isDown || k.RIGHT.isDown) - Number(k.A.isDown || k.LEFT.isDown),
      Number(k.S.isDown || k.DOWN.isDown) - Number(k.W.isDown || k.UP.isDown),
    );
    const moving = direction.lengthSq() > 0;
    const { x, y } = this.position;
    if (moving) {
      direction.normalize();
      this.facing = { x: direction.x, y: direction.y };
      const groundDirection = caveDirection(this.layout.relief,x,y,direction.x,direction.y);
      moveActor(this.position,groundDirection,Math.min(delta,50),
        (px,py)=>caveCanStand(this.layout,this.veins,px,py));
      if(Math.hypot(this.position.x-x,this.position.y-y)>.01&&this.mining&&(!this.mining.vein.excavation||!wallMineCandidate(this.layout,this.position,this.mining.vein.id)))this.mining=null;
    }
    const actuallyMoving=Math.hypot(this.position.x-x,this.position.y-y)>.01;
    if(actuallyMoving&&!this.mining&&this.game.loop.time>=this.portalCooldownUntil){
      const link=caveWalkPassage(this.layout,this.position,this.expedition.sample,true);
      if(link){this.returning=true;this.base.health=this.health;this.base.zoom=this.zoom;this.base.saveProgress?.();this.scene.start('Passage',{...link,from:{...this.position,zone:'cave'}});return;}
    }

    const distance = point => Math.hypot(point.x - this.position.x, point.y - this.position.y);
    const atExit = distance(this.layout.exit) < 55;
    const interact=this.caveKeyPresses.delete('T');
    const site=this.layout.sector===1?sampleSite(this.layout):null;
    const passage=chooseCavePassage(this.layout,this.position,this.expedition.sample);
    const nearSample=this.expedition.sample.stage==='available'&&site&&distance(site)<SAMPLE_RANGE;
    const events=roomEvents(this.layout,this.expedition.roomEvents,this.veins);
    const nearEvent=nearbyRoomEvent(events,this.position);
    if(interact&&!passage&&!nearSample&&nearEvent){
      const player={...this.position,zone:'cave',health:this.health,bag:gameState};
      const result=claimRoomEvent(this.layout,this.expedition.roomEvents,this.enemies,player,nearEvent.id,this.expedition.roomTrial,this.veins);
      this.health=player.health;this.base.health=this.health;this.roomEventNotice=roomEventFeedback(nearEvent,result);this.roomEventNoticeAt=time;
      if(!result.error){this.mining=null;this.base.saveProgress?.();}
    }
    if(interact&&nearSample){claimSample(this.expedition.sample,{...this.position,zone:'cave',id:'solo'},site);this.mining=null;this.base.saveProgress?.();}
    updateCaveFreight(this,freightStation(this.base.units),gameState,(resource,quantity,feedback)=>{
      const result=loadFreight(freightStation(this.base.units),{...this.position,zone:'cave',bag:gameState},this.layout,resource,quantity);
      if(!result.error){this.base.saveProgress?.();feedback('Отправлено: '+result.moved+' ед.');}
      else feedback({'no-power':'Нет питания','freight-busy':'Груз в пути','freight-full':'Буфер заполнен','freight-depth':'Линия ещё не проведена'}[result.error]??'Подойди к площадке');
    });
    paintExpeditionSample(this,this.expedition.sample);paintCaveShaft(this,this.expedition.sample);paintRoomEvents(this,roomEvents(this.layout,this.expedition.roomEvents,this.veins),this.enemies);
    this.effects.clear();
    this.dust(time);
    const burst=stepRoomTrial(this.layout,this.expedition.roomTrial,[{...this.position,health:this.health}],Math.min(delta,50));
    if(burst&&caveBurstHits(this.layout,burst,this.position))this.hurt(time,burst.damage);
    paintTrialPulse(this.effects,this.layout,this.expedition.roomTrial,time);
    this.wildlife(time,Math.min(delta,50)/1000);
    if(this.returning)return;
    this.drawMap();updateCaveSurvey(this,time);
    if(interact&&passage==='surface'){this.leave(false);return;}
    if(interact&&(passage==='descend'||passage==='ascend')){
      this.returning=true;this.base.health=this.health;this.base.zoom=this.zoom;
      const sector=this.layout.sector+(passage==='descend'?1:-1);
      this.base.saveProgress?.();
      this.scene.restart({expedition:this.expedition,sector,arrival:passage==='ascend'?'up':'down'});return;
    }

    const pointer=this.input.activePointer,screen=this.cameras.main.getWorldPoint(pointer.x,pointer.y);
    const targetId=caveMiningAim(this.layout,this.veins,this.position,screen);
    const selected=caveMineTarget(this.layout,this.veins,this.position,targetId);
    updateCaveIndustryVisual(this,this.industry,freightStation(this.base.units),this.veins,gameState,this.base.stock,targetId,(type,fields,feedback)=>{
      const player={...this.position,zone:'cave',bag:gameState,stock:this.base.stock},station=freightStation(this.base.units);let result;
      if(type==='cave-cable-place')result=placeCaveCable(station,this.layout,this.industry,this.veins,player);
      else if(type==='cave-cable-remove')result=removeCaveCable(this.layout,this.industry,player);
      else if(type==='cave-probe-deploy')result=deployCaveProbe(station,this.layout,this.industry,this.veins,player,fields.targetId);
      else if(type==='cave-probe-auto')result=upgradeCaveProbe(station,this.layout,this.industry,player,fields.targetId);
      else if(type==='cave-probe-follow')result=upgradeCaveProbeFollow(station,this.layout,this.industry,player,fields.targetId,this.base.expedition.rocketModules??0);
      else if(type==='cave-carrier-take')result=takeCaveCarrier(this.industry,player,fields.targetId);
      else result=takeCaveProbe(this.layout,this.industry,player,fields.targetId,type==='cave-probe-remove');
      if(!result.error){this.base.saveProgress?.();feedback(type==='cave-probe-deploy'?'Модуль установлен':type==='cave-cable-place'?'Кабель подключён':'Операция выполнена');}
      else feedback({'industry-unlinked':'Нет открытой связки с кабелем','industry-limit':'Лимит модулей','industry-occupied':'Грань уже занята','industry-carrier-active':'Сначала заберите груз капсулы','research-incomplete':'Нужна 4-я ступень наземной программы','materials':'Не хватает деталей','no-resource':'Наведись на открытую грань','freight-depth':'Глубина не подключена'}[result.error]??'Действие недоступно');
    },time);

    const vein=selected?(selected.center?selected:{...selected,center:{x:selected.x,y:selected.y}}):null;
    if(this.caveKeyPresses.delete('F'))this.mineIntentUntil=time+300;
    if (time<=this.mineIntentUntil && vein && (!actuallyMoving||vein.excavation) && !this.mining) {
      this.mineIntentUntil=-Infinity;
      const aim = project(vein.center.x - x, vein.center.y - y);
      aim.y+=this.layout.relief.height(x,y)-this.layout.relief.height(vein.center.x,vein.center.y);
      const length = Math.hypot(aim.x, aim.y);
      if (length) this.facing = { x: aim.x / length, y: aim.y / length };
      this.mining = { vein, elapsed: 0 };
      if(vein.excavation)prepareCaveExcavation(this,vein.id);
    }
    let hint = atExit ? (this.layout.sector>1?'T — подняться выше':'T — на поверхность') : vein ? vein.excavation?(shaftSite(this.layout)?.gateId===vein.id?'F — вскрыть трещину в породе':this.layout.annexes?.some(a=>a.gateId===vein.id)?'F — вскрыть боковую полость':vein.geology?'F — '+vein.geology.name+' · месторождение':'F — копать базальт'):vein.sealed?'F — вскрыть хрупкую породу':'F — добыть кристаллы' : 'Выход отмечен тёплым светом';
    if (time - this.lastMinedAt < 1500) hint = this.lastExcavationReward??(this.lastMinedSealed?'Скрытый проход открыт · +3 камня':'Добыто '+gearCrystalYield(this.base.gear,this.layout.sector,crystalYield(this.layout.sector))+' кристалла');
    if (this.mining) {
      this.mining.elapsed += Math.min(delta, 50);
      const progress = this.mining.elapsed / gearMiningTime(this.base.gear,mineableTime(this.mining.vein));
      hint = `Добыча · ${Math.min(100, Math.floor(progress * 100))}%`;
      if (progress >= 1) {
        const mined = this.mining.vein;
        this.depleted.add(mined.id);
        this.veins = this.veins.filter(candidate => candidate.id !== mined.id);
        mined.view?.destroy();
        mined.glow?.destroy();
        this.lastMapKey='';this.lastExcavationReward=null;
        if(mined.excavation){this.layout.dug.add(mined.id);refreshExcavatedWalls(this);const r=rewardExcavation(gameState,this.layout.sector,mined.id,this.layout,this.base.gear);const annex=this.layout.annexes?.find(a=>a.gateId===mined.id);this.lastExcavationReward=(annex?annexProfile(annex.kind).name+' открыта':'Проход расширен')+' · '+Object.entries(r).map(([k,n])=>'+'+n+' '+(materialNames[k]??k)).join(' · ');}else if(mined.sealed)gameState.stone+=3;else {gameState.crystal += gearCrystalYield(this.base.gear,this.layout.sector,crystalYield(this.layout.sector));if(this.layout.sector>1)gameState.resonite+=Math.min(5,this.layout.sector-1);}this.lastMinedSealed=Boolean(mined.sealed);this.base.saveProgress?.();
        this.lastMinedAt = time;
        this.mining = null;
        hint = this.lastExcavationReward??(this.lastMinedSealed?'Скрытый проход открыт · +3 камня':'Добыто '+gearCrystalYield(this.base.gear,this.layout.sector,crystalYield(this.layout.sector))+' кристалла');
      }
    }
    if(time-this.lastEncounterRewardAt<2600)hint=this.lastEncounterName+' повержен · +'+this.lastEncounterReward+' кристаллов';
    if(nearEvent&&!this.mining)hint=roomEventHint(nearEvent,this.enemies,this.health,this.expedition.roomTrial);
    if(this.expedition.roomTrial?.active)hint=`Испытание жилы · ${Math.ceil((12000-this.expedition.roomTrial.active.elapsed)/1000)} с · останься в камере`;
    if(time-this.roomEventNoticeAt<2600)hint=this.roomEventNotice;
    if(nearSample&&this.expedition.sample.stage==='available')hint='T — забрать глубинный образец';
    if(passage==='locked')hint='Разлом заперт: нужен глубинный анализатор на базе';
    if(passage==='descend')hint='Войди в разлом · T — быстрый спуск';
    if(passage==='ascend')hint='Пройди к выходу · T — быстрый подъём';
    if(passage==='surface')hint='Пройди к выходу · T — быстрый подъём';
    const radio=baseRadio({phase:this.base.phase,coreHealth:gameState.coreHealth,nextWaveIn:this.base.nextWaveIn,hasCore:this.base.hasCore(),defenses:defenseTelemetry(this.base.units),raidSignal:this.base.ecology?.raidSignal});
    const encounter=caveCreatureStatus(this.enemies,this.position,time);
    if(time-(this.medgelNoticeAt??-Infinity)<1800)hint=this.medgelNotice;
    updateCaveHud({title:sectorTitle(this.layout.sector),depth:this.layout.sector,health:this.health,gear:this.base.gear,bag:gameState,radio,hint,guidance:sampleHint(this.expedition.sample,'solo',this.layout.sector,this.enemies.some(isCaveBoss)),encounter});
    this.prompt.setText(sectorTitle(this.layout.sector)+" · уровень "+this.layout.sector+" · Здоровье "+this.health+gearSummary(this.base.gear)+radio+"\n"+describeMaterials(gameState,['stone','crystal','resonite','hematite','cuprite'])+"\n"+describeMaterials(gameState,['cassiterite','sulfur','membrane','medgel'])+"\n"+sampleHint(this.expedition.sample,'solo',this.layout.sector,this.enemies.some(isCaveBoss))+"\n"+hint+(encounter?"\n"+encounter:""));
    const pose=shotPose(this.facing,this.shotFacing,time,this.playerShotAt,carbine.cooldown,Boolean(this.mining));
    placeActor(this.player, this.layout.relief.project(this.position.x, this.position.y), pose.facing, false, {
      occlusion:true,recoil:pose.recoil,equipment: this.mining ? 'drill' : 'carbine', aiming:pose.aiming,
      mining: this.mining?.elapsed / gearMiningTime(this.base.gear,mineableTime(this.mining?.vein)),gear:this.base.gear,
      moving: this.position.x !== x || this.position.y !== y,
      moveFacing:moving?direction:this.facing,
      terrainPose:true,slope:caveWorldGrade(this.layout.relief,x,y,this.position.x-x,this.position.y-y),
      time,
    });
    const veinTarget=this.mining?.vein?.center;
    actorVfx(this,'player',this.position.x,this.position.y,this.position.x!==x||this.position.y!==y,time,veinTarget?{...veinTarget,kind:this.mining?.vein.excavation||this.mining?.vein.sealed?'stone':'crystal',wall:!!this.mining?.vein.excavation}:null);
    updateWorldVfx(this,time,delta);
    const frame=this.surfaceCamera.update(this.position,delta,this.position.x!==x||this.position.y!==y);
    this.heightLens?.setPosition(this.position,delta,frame.reset);
    applyCameraFrame(this.surfaceCamera,this.cameras.main,this.cameraAnchor,frame);
    updateUndergroundSeams(this);updateCaveOcclusion(this,[this.player],delta);
  }
}
