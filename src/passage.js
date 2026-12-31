import {passageHalfWidth} from '../shared/simulation/world-walk.js';
import {updateTransitionAtmosphere} from './transition-atmosphere.js';
import {updateUndergroundSeams,disposeUndergroundSeams} from './underground-seams-visual.js';
import {updateSurfaceApron} from './transition-apron.js';

import {initCaveSurvey,updateCaveSurvey,hideCaveSurvey} from './cave-survey.js';
import {hideCaveIndustry} from './cave-industry-visual.js';
import {updateCaveHud,hideCaveHud} from './cave-hud.js';
import Phaser from 'phaser';
import {caveDirection,caveWorldGrade} from '../shared/simulation/cave-relief.js';
import {updateOrbit} from './orbit-view.js';
import {applyCameraFrame} from './surface-camera.js';
import {paintCaveMaterial,createCaveWalls,updateCaveOcclusion} from './cave-visual.js';
import {createCaveExit} from './cave-effects.js';
import {driftingDust} from './atmosphere.js';
import {cameraRenderZoom} from './height-lens.js';
import {placeActor} from './primitives.js';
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
export function updateRoof(scene,p){
 updateSurfaceApron(scene,p);
 if(!p||(!scene.apron?.length&&!scene.lowerApron?.length))return;
 const high=scene.layout.upper,low=scene.layout.lower;
 const band=scene.apron?.length?Math.max(0,Math.min(1,Math.round((high.y-12-p.y)/4)/56)):1;
 const lowerBand=scene.lowerApron?.length?Math.max(0,Math.min(1,Math.round((p.y-low.y-12)/4)/56)):1;
 if(scene.coverBand===band&&scene.lowerCoverBand===lowerBand)return;
 const initial=scene.coverBand===undefined;scene.coverBand=band;scene.lowerCoverBand=lowerBand;
 if(initial&&scene.apron?.length)for(const wall of scene.caveForeground)wall.image.setAlpha(Math.min(1,band*2));
 for(const tile of scene.apron??[])tile.setVisible(band<1);
 for(const tile of scene.lowerApron??[])tile.setVisible(lowerBand<1);
 const coverage=(x,y,lip,d,b)=>{
  const edge=passageHalfWidth(d)+6-Math.abs(x-lip.x),s=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);},core=s((d+8)/12)*s((edge+6)/12)*s((240-d)/100);
  return core+(1-core)*b*b*(3-2*b);
 };
 scene.floorMesh.groundCoverage(band===1&&lowerBand===1?null:(x,y)=>Math.min(
  coverage(x,y,high,high.y-12-y,band),coverage(x,y,low,y-low.y-12,lowerBand)));
}
export function updatePassageVisual(scene,depth){
 updateCaveSurvey(scene,scene.time.now);updateUndergroundSeams(scene);
 for(const marker of scene.passageMarkers??[])marker.label.setVisible(Boolean(scene.position&&Math.hypot(scene.position.x-marker.exit.x,scene.position.y-marker.exit.y)<78));
 const p=scene.motion?.position??scene.position,relief=scene.layout.relief;
 updateRoof(scene,p);updateTransitionAtmosphere(scene,p);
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

export class Passage {
 create({depth,side}){
  this.depth=depth;this.side=side;
  this.layout=this.journey.frame.layout;
  hideExpeditionHUD();hideCaveFreight();hideCaveHud();hideCaveIndustry();hideCaveSurvey(this);initCaveSurvey(this);this.events.once('shutdown',()=>{hideCaveHud();disposeUndergroundSeams(this);});
  drawPassageTerrain(this);this.dust=driftingDust(this,true);
  this.passageText=createPassageText(this);
  this.keys=this.input.keyboard.addKeys('W,A,S,D,UP,LEFT,DOWN,RIGHT');
 }
 update(time,delta){
  if(this.finished)return;
  updateOrbit(this,delta);this.base.advanceBase(time,delta,true);if(this.base.phase==='lost'){this.finished=true;this.journey.shortcut(0);return;}
  const k=this.keys,d=new Phaser.Math.Vector2(Number(k.D.isDown||k.RIGHT.isDown)-Number(k.A.isDown||k.LEFT.isDown),Number(k.S.isDown||k.DOWN.isDown)-Number(k.W.isDown||k.UP.isDown));
  const before={...this.position};
  if(d.lengthSq()){
   d.normalize();this.facing={x:d.x,y:d.y};
   if(this.journey.move(caveDirection(this.layout.relief,this.position.x,this.position.y,d.x,d.y),Math.min(delta,50)))return;
  }
  const moving=before.x!==this.position.x||before.y!==this.position.y;
  const camera=this.cameras.main;camera.setZoom(Phaser.Math.Linear(camera.zoom,cameraRenderZoom(camera,this.zoom),1-Math.exp(-delta/165)));
  const frame=this.surfaceCamera.update(this.position,delta,moving);this.heightLens?.setPosition(this.position,delta,frame.reset);applyCameraFrame(this.surfaceCamera,camera,this.cameraAnchor,frame);
  placeActor(this.player,this.layout.relief.project(this.position.x,this.position.y),this.facing,false,{equipment:'carbine',gear:this.base.gear,moving,moveFacing:this.facing,terrainPose:true,occlusion:true,slope:caveWorldGrade(this.layout.relief,before.x,before.y,this.position.x-before.x,this.position.y-before.y),time});
  updatePassageVisual(this,this.depth);updateCaveOcclusion(this,[this.player],delta);this.dust?.(time);
 }
}
