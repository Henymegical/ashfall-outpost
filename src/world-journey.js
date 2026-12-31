import {updateTransitionAtmosphere} from './transition-atmosphere.js';
import Phaser from 'phaser';
import {activeTerrain} from '../shared/simulation/terrain.js';
import {canStand} from '../shared/simulation/world.js';
import {surveyCave} from '../shared/simulation/cave-layout.js';
import {excavationOpen} from '../shared/simulation/cave-excavation.js';
import {finishSampleTrip} from '../shared/simulation/expedition.js';
import {walkWorld,worldFrame,physicalPoint,restoreJourney} from '../shared/simulation/world-walk.js';
import {cameraSettings,project} from './projection.js';
import {enableHeightLens,disableHeightLens} from './height-lens.js';
import {updateOrbit} from './orbit-view.js';
import {selectCaveProgress,migrateCaveProgress} from './expedition-progress.js';
import {hideSurfaceSurvey} from './surface-survey.js';
import {hideExpeditionHUD} from './expedition-visual.js';
import {disposeUndergroundSeams} from './underground-seams-visual.js';
import {Cave} from './cave.js';
import {Passage,updateRoof} from './passage.js';
import {captureSurfaceApron,attachSurfaceApron} from './transition-apron.js';

// One Phaser scene owns input, time, actor, camera and the surface simulation.
// Underground render records borrow these services and own only their assets
// and subscriptions. A chart change translates the floating render origin.
export class WorldJourney {
  constructor(base){
    this.base=base;
    this.actor={zone:'surface',caveSector:1,passageDepth:0,...base.position};
    this.frame=worldFrame(activeTerrain,this.actor);
    this.access={surface:(x,y)=>canStand(x,y,base.props),cave:n=>this.cave(n),expedition:base.expedition.sample};
    base.events.once('shutdown',()=>this.release());
  }
  cave(n){
    if(this.view?.zone==='cave'&&this.view.layout.sector===n)return this.view;
    if(this.neighbor?.layout.sector===n)return this.neighbor;
    const layout=surveyCave(n,activeTerrain.seed),progress=this.base.expedition.levels?.[n];
    if(progress)migrateCaveProgress(progress,layout);
    const ids=progress?.depleted??new Set();
    excavationOpen(layout,ids);
    const veins=[];
    layout.grid.forEach((row,j)=>row.forEach((cell,i)=>{
      if(cell==='c'&&!ids.has(j*row.length+i))veins.push({x:i*64+32,y:j*64+32});
    }));
    return this.neighbor={layout,veins};
  }
  save(){
    if(!this.view)return null;
    return {zone:this.actor.zone,depth:this.frame.depth,side:this.actor.passageSide,
      world:physicalPoint(this.frame,this.view.position)};
  }
  restore(data){
    const actor=restoreJourney(activeTerrain,data,this.access);
    if(!actor)return;
    const p={x:actor.x,y:actor.y};
    Object.assign(this.actor,actor,p);
    this.mount({arrivalPosition:p},false);
  }
  move(direction,dt,locked=false){
    const current=this.view??this.base,p=current.position,a=this.actor;
    a.x=p.x;a.y=p.y;
    const side=a.passageSide;
    this.access.locked=locked;
    const changed=walkWorld(activeTerrain,a,direction,dt,this.access);
    if(!changed){p.x=a.x;p.y=a.y;return false;}
    if(a.zone==='surface'){
      if(side==='lower'){
        finishSampleTrip(this.base.expedition.sample,'solo',true);
        this.base.health=Math.min(100,this.base.health+25);
      }
      this.base.position={x:a.x,y:a.y};
      selectCaveProgress(this.base,1);
    }
    this.mount({arrivalPosition:{x:a.x,y:a.y}},true);
    return true;
  }
  shortcut(sector,arrival='down'){
    Object.assign(this.actor,{zone:sector?'cave':'surface',caveSector:sector||1,passageDepth:0,passageSide:''});
    this.mount({arrival},false);
  }
  trackSurface(obj){
    if(this.view&&obj.scene){
      this.surface.set(obj,obj.cameraFilter);
      obj.cameraFilter|=this.base.cameras.main.id;
      const records=this.surface;
      obj.once('destroy',()=>records.delete(obj));
    }
    return obj;
  }
  // Surface chunks are already in memory. Keep drawing their real triangles
  // outside the cut while the actor stands on the first incline.
  attachApron(current,backing){
    const base=this.base,views=base.surfaceGroundStream?.views;
    if(current.zone!=='passage')return;
    if(current.depth===1)current.surfaceApronProps=attachSurfaceApron(current,this.surfaceApronRecords,this.frame.offset);
    if(backing){
      const offset=this.frame.offset,from=backing.offset;
      backing.mesh.relocateGround({x:from.x-offset.x,y:from.y-offset.y,z:from.z-offset.z});
      const mesh=backing.mesh.setDepth(-13);
      if(backing.side==='lower')current.lowerApron=[mesh];
      else {current.apron=[mesh];return;}
    }
    if(!views?.size||current.depth!==1)return;
    const {x,y,z}=this.frame.offset,tiles=[];
    for(const {image} of views.values()){
      if(!image.scene||!image.relocateGround)continue;
      image.relocateGround({x:-x,y:-y,z:-z});
      image.cameraFilter=this.surface.get(image)??0;
      image.setDepth(-13);
      tiles.push(image);
    }
    current.apron=tiles;
    current.events.once('shutdown',()=>{
      for(const image of tiles)if(image.scene){
        image.relocateGround({x:0,y:0,z:0});
        image.setDepth(-3).setVisible(true);
        image.cameraFilter|=base.cameras.main.id;
      }
    });
  }
  release(retain){
    if(!this.view)return;
    this.view.events.emit('shutdown');
    this.view.events.removeAllListeners();
    for(const obj of [...this.base.children.list]){
      if(obj!==retain&&!this.surface.has(obj)&&obj.scene)obj.destroy();
    }
    this.view=null;
  }
  mount(options,walking){
    const start=performance.now();
    const base=this.base,old=this.view??base,camera=base.cameras.main;
    const rig=base.surfaceCamera,prev=this.frame,a=this.actor;
    const facing=old.facing;
    base.zoom=old.zoom;
    if(!this.view){
      base.caveEnteredAt=base.game.loop.time;
      base.select(false);base.mining=null;
      hideSurfaceSurvey(base);hideExpeditionHUD();disposeUndergroundSeams(base);
      document.getElementById('hud').hidden=true;
      this.surfaceApronRecords=captureSurfaceApron(base);
      this.surface=new Map(base.children.list.map(o=>[o,o.cameraFilter]));
      for(const obj of this.surface.keys())if(obj!==base.player)obj.cameraFilter|=camera.id;
    }
    const beforeRelease=performance.now();disableHeightLens(camera);
    const backing=walking&&a.zone==='passage'&&prev.zone==='cave'&&old.floorMesh?.scene
      ?{mesh:old.floorMesh,offset:prev.offset,side:a.passageDepth===prev.depth+1?'upper':'lower'}:null;
    this.release(backing?.mesh);
    const released=performance.now();
    this.frame=worldFrame(activeTerrain,a);
    let current=base;
    if(a.zone!=='surface'){
      current=this.view=a.zone==='cave'?new Cave():new Passage();
      for(const name of ['sys','game','time','input','add','make','tweens','scale','textures','cameras','children','player','cameraAnchor','surfaceCamera']){
        current[name]=base[name];
      }
      Object.assign(current,{events:new Phaser.Events.EventEmitter(),zone:a.zone,base,journey:this,
        zoom:base.zoom,position:options.arrivalPosition,viewAngle:cameraSettings.yaw});
      current.create({...options,depth:a.passageDepth,side:a.passageSide,sector:a.caveSector,expedition:base.expedition});
      current.facing=facing;
      this.attachApron(current,backing);
      if(current.apron||current.lowerApron)updateRoof(current,current.position);
    }else{
      for(const [obj,filter] of this.surface)if(obj.scene)obj.cameraFilter=filter;
      this.surface=null;
      document.getElementById('hud').hidden=false;
      base.caveEnteredAt=null;base.facing=facing;
      base.updateStatus();
    }
    const created=performance.now();
    const relief=current===base?null:current.layout.relief;
    rig.relief=relief??true;
    const pos=current.position;
    updateTransitionAtmosphere(current,pos);
    if(walking){
      rig.rebase(prev.offset,this.frame.offset);
    }else rig.reset(pos);
    camera.removeBounds();
    rig.suspendedBounds=null;
    base.cameraAnchor.setPosition(rig.anchor.x,rig.anchor.y);
    camera.centerOn(rig.anchor.x,rig.anchor.y);
    current.heightLens=enableHeightLens(current,camera,pos,relief);
    if(current===base)updateOrbit(base,0);
    const foot=relief?relief.project(pos.x,pos.y):project(pos.x,pos.y);
    base.player.setPosition(foot.x,foot.y-(relief?0:this.frame.height(pos.x,pos.y))).setAlpha(1);
    Object.assign(a,pos,{world:physicalPoint(this.frame,pos)});
    this.neighbor=null;
    base.saveProgress?.();
    this.lastMount={zone:a.zone,depth:this.frame.depth,walking,hideMs:beforeRelease-start,releaseMs:released-beforeRelease,createMs:created-released,totalMs:performance.now()-start,material:current.lastRegionPreparation??null};
  }
}
