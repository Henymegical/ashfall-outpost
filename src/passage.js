import {updateUndergroundSeams,disposeUndergroundSeams} from './underground-seams-visual.js';
import {portalTransfer} from '../shared/simulation/underground-topology.js';
import {initCaveSurvey,updateCaveSurvey,hideCaveSurvey} from './cave-survey.js';
import {hideCaveIndustry} from './cave-industry-visual.js';
import {updateCaveHud,hideCaveHud} from './cave-hud.js';
import {caveGarden} from './cave-garden.js';
import {randomSource} from '../shared/simulation/geography.js';
import Phaser from 'phaser';
import {surveyPassage,passageArrival,passageExitSide,PASSAGE_UPPER,PASSAGE_LOWER,PASSAGE_COOLDOWN} from '../shared/simulation/passage.js';
import {caveDirection,caveWorldGrade} from '../shared/simulation/cave-relief.js';
import {caveStratum} from '../shared/simulation/cave-sector.js';
import {finishSampleTrip} from '../shared/simulation/expedition.js';
import {CAVE_ENTRY,activeTerrain} from '../shared/simulation/terrain.js';
import {moveActor,canStand} from '../shared/simulation/world.js';
import {cameraSettings} from './projection.js';
import {bindOrbit,updateOrbit} from './orbit-view.js';
import {SurfaceCameraRig,applyCameraFrame} from './surface-camera.js';
import {paintCaveMaterial,createCaveWalls,updateCaveOcclusion} from './cave-visual.js';
import {createCaveExit} from './cave-effects.js';
import {driftingDust} from './atmosphere.js';
import {enableHeightLens,cameraRenderZoom} from './height-lens.js';
import {placeActor} from './primitives.js';
import {selectCaveProgress} from './expedition-progress.js';
import {hideExpeditionHUD} from './expedition-visual.js';
import {hideCaveFreight} from './cave-freight.js';

export function drawPassageTerrain(scene){
 const layout=scene.layout;scene.surfaceRelief=false;scene.caveDecor=[];scene.caveDecorSort=null;scene.caveVfx={fungi:[],vents:[],crystals:[],exit:null};
 paintCaveMaterial(scene,layout.grid,64);createCaveWalls(scene,null,layout.grid,64);
 // Warm opening above; cool reflected minerals below. They guide the
 // direction along the real ramp without a menu or automatic cutscene.
 const upper=createCaveExit(scene,layout.upper),lower=createCaveExit(scene,layout.lower);
 upper.label.setText(layout.sector===1?'↑ ПОВЕРХНОСТЬ':'↑ ВЫШЕ');
 lower.label.setText('↓ ПЛАСТ '+layout.sector).setColor('#a9dbca').setBackgroundColor('#192b2d');
 scene.passageMarkers=[upper,lower];
 return scene;
}
export function updatePassageVisual(scene,depth){
 updateCaveSurvey(scene,scene.time.now);updateUndergroundSeams(scene);
 for(const marker of scene.passageMarkers??[])marker.label.setVisible(Boolean(scene.position&&Math.hypot(scene.position.x-marker.exit.x,scene.position.y-marker.exit.y)<130));
 const p=scene.motion?.position??scene.position,relief=scene.layout.relief;
 if(scene.passageText&&p){
  const upper=depth===1?'Поверхность':'Пласт '+(depth-1),text=upper+' ↔ Пласт '+depth+'\nНаклонный переход · иди к выходу или вернись назад';
  updateCaveHud({title:upper+' / Пласт '+depth,depth,health:scene.health??scene.base?.health,hint:'Иди вдоль склона или вернись назад',guidance:'Тёплый выход ведёт вверх, нижний проход — глубже.',passage:{progress:(scene.layout.upper.y-p.y)/(scene.layout.upper.y-scene.layout.lower.y)}});
  const camera=scene.cameras.main,z=cameraRenderZoom(camera,1)/camera.zoom;
  scene.passageText.setText(text).setScale(z).setPosition(camera.width/2+(16-camera.width/2)*z,camera.height/2+(16-camera.height/2)*z);
 }
}
export function createPassageText(scene){
 return scene.add.text(16,16,'',{fontFamily:'monospace',fontSize:'15px',color:'#e4e6d7',backgroundColor:'#171824',padding:{x:9,y:7}}).setScrollFactor(0).setDepth(20001).setVisible(false);
}

export class Passage extends Phaser.Scene{
 constructor(){super('Passage');}
 create({depth,side,from}){
  this.base=this.scene.get('Planet');this.depth=depth;this.side=side;this.viewAngle=undefined;this.finished=false;
  this.layout=surveyPassage(activeTerrain.seed,depth);const desired=from&&portalTransfer(activeTerrain,depth,side,from.zone,from)?.position;this.position=desired&&this.layout.open(desired.x,desired.y)?desired:passageArrival(this.layout,side);this.facing={x:0,y:side===PASSAGE_UPPER?-1:1};
  hideExpeditionHUD();hideCaveFreight();hideCaveHud();hideCaveIndustry();hideCaveSurvey(this);initCaveSurvey(this);this.events.once('shutdown',()=>{hideCaveHud();disposeUndergroundSeams(this);});
  drawPassageTerrain(this);this.dust=driftingDust(this,true);
  this.player=this.add.graphics();this.passageText=createPassageText(this);
  this.surfaceCamera=new SurfaceCameraRig(this.layout.relief);const frame=this.surfaceCamera.reset(this.position);
  this.cameraAnchor=this.add.zone(frame.x,frame.y,1,1);const camera=this.cameras.main;
  camera.setBackgroundColor(caveStratum(depth).background).centerOn(frame.x,frame.y).startFollow(this.cameraAnchor,false,1,1);
  this.zoom=this.base.zoom??1.5;this.heightLens=enableHeightLens(this,camera,this.position,this.layout.relief);camera.setZoom(cameraRenderZoom(camera,this.zoom));
  this.keys=this.input.keyboard.addKeys('W,A,S,D,UP,LEFT,DOWN,RIGHT');bindOrbit(this);
  this.input.on('wheel',(_pointer,_objects,_dx,dy)=>{if(dy)this.zoom=Phaser.Math.Clamp(this.zoom-Math.sign(dy)*.12,.75,1.65);});
  placeActor(this.player,this.layout.relief.project(this.position.x,this.position.y),this.facing,false,{equipment:'carbine',gear:this.base.gear,terrainPose:true,occlusion:true});
 }
 update(time,delta){
  if(this.finished)return;
  updateOrbit(this,delta);this.base.advanceBase(time,delta,true);if(this.base.phase==='lost'){this.finished=true;this.scene.stop();return;}
  const k=this.keys,d=new Phaser.Math.Vector2(Number(k.D.isDown||k.RIGHT.isDown)-Number(k.A.isDown||k.LEFT.isDown),Number(k.S.isDown||k.DOWN.isDown)-Number(k.W.isDown||k.UP.isDown));
  const before={...this.position};
  if(d.lengthSq()){
   d.normalize();this.facing={x:d.x,y:d.y};
   moveActor(this.position,caveDirection(this.layout.relief,this.position.x,this.position.y,d.x,d.y),Math.min(delta,50),(x,y)=>this.layout.open(x,y));
  }
  const moving=before.x!==this.position.x||before.y!==this.position.y,side=moving?passageExitSide(this.layout,this.position):null;
  if(side){this.finish(side);return;}
  const camera=this.cameras.main;camera.setZoom(Phaser.Math.Linear(camera.zoom,cameraRenderZoom(camera,this.zoom),1-Math.exp(-delta/165)));
  const frame=this.surfaceCamera.update(this.position,delta,moving);this.heightLens?.setPosition(this.position,delta,frame.reset);applyCameraFrame(this.surfaceCamera,camera,this.cameraAnchor,frame);
  placeActor(this.player,this.layout.relief.project(this.position.x,this.position.y),this.facing,false,{equipment:'carbine',gear:this.base.gear,moving,moveFacing:this.facing,terrainPose:true,occlusion:true,slope:caveWorldGrade(this.layout.relief,before.x,before.y,this.position.x-before.x,this.position.y-before.y),time});
  updateCaveOcclusion(this,[this.player],delta);updatePassageVisual(this,this.depth);this.dust?.(time);
 }
 finish(side){
  if(this.finished)return;this.finished=true;
  const base=this.base;base.zoom=this.zoom;base.portalCooldownUntil=this.game.loop.time+PASSAGE_COOLDOWN;const desired=portalTransfer(activeTerrain,this.depth,side,'passage',this.position)?.position;
  if(side===PASSAGE_UPPER&&this.depth===1){
   if(this.side===PASSAGE_LOWER){finishSampleTrip(base.expedition.sample,'solo',true);base.health=Math.min(100,base.health+25);}
   base.position=desired&&canStand(desired.x,desired.y,base.props)?desired:{...CAVE_ENTRY};selectCaveProgress(base,1);base.caveReport='Возвращение по наклонному проходу';base.saveProgress?.();this.scene.stop();this.scene.resume('Planet');return;
  }
  const sector=side===PASSAGE_LOWER?this.depth:this.depth-1;
  this.scene.start('Cave',{depleted:base.depletedCaveVeins,expedition:base.expedition,sector,arrival:side===PASSAGE_UPPER?'up':'down',arrivalPosition:desired});
 }
}
