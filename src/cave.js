import {caveGarden} from './cave-garden.js';
import {isPrimaryPress,shotPose} from './fire-input.js';
import {enableHeightLens,cameraRenderZoom} from './height-lens.js';
import {projectShot,worldAim,worldShot} from '../shared/simulation/shot.js';
import {bindOrbit,updateOrbit} from './orbit-view.js';
import {SurfaceCameraRig} from './surface-camera.js';
import {caveCanStand,createCaveCreature,stepCaveCreature} from '../shared/simulation/cave.js';
import Phaser from 'phaser';
import { PixelBrush } from './pixel-brush.js';
import { paintCaveMaterial, createCaveWalls, updateCaveOcclusion } from './cave-visual.js';
import {caveActorVisible,createCaveExit,updateCaveEnvironment,paintVentMouth,drawCaveVent,drawCaveAttack,drawCaveSpore} from './cave-effects.js';
import { surveyCave, TILE as tile, centerOf } from './cave-layout.js';
import { driftingDust, lightPool, fitGroundLight } from './atmosphere.js';
import { drawRounds, carbine } from './projectiles.js';
import { project, unproject } from './projection.js';
import {CAVE_MOUTH,CAVE_ENTRY,projectSurface} from '../shared/simulation/terrain.js';
import { caveCreaturePose } from './creature-motion.js';
import { createProp, placeActor } from './primitives.js';
import { gameState, randomSource, moveActor, SPAWN } from './world.js';
import { tick } from './factory.js';

export {CAVE_MOUTH as caveMouth,CAVE_ENTRY as caveEntry};
export const caveEntryRange = 62;

const mineRange = 56;
const mineDuration = 1100;
const dist = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);

export function drawCaveMouth(scene, prop) {
  // A collapsed sinkhole in the terrain depression, not a standing arch.
  const foot=projectSurface(prop.x+prop.w/2,prop.y+prop.h/2);
  const view=scene.add.graphics({x:foot.x,y:foot.y}).setDepth(-.75);
  const g=new PixelBrush(view);
  const ring=[[-45,-2],[-38,-15],[-21,-23],[5,-24],[28,-16],[43,-6],[45,5],[29,17],[2,22],[-24,16],[-40,9]];
  const shape=(scale,dy=0)=>ring.map(([x,y])=>({x:x*scale,y:y*scale+dy}));
  g.fillStyle(0x28232f,.9).fillPoints(shape(1.12,2),true);
  g.fillStyle(0x73616f).fillPoints(shape(1),true);
  g.fillStyle(0x4b3b50).fillPoints(shape(.87,1),true);
  g.fillStyle(0x292733).fillPoints(shape(.70,3),true);
  g.fillStyle(0x13121d).fillPoints(shape(.56,5),true);
  g.fillStyle(0x0d111a).fillPoints(shape(.44,5),true);
  // Exposed strata along the front lip, cracks and descending mineral trail.
  g.lineStyle(2,0xa18a88,.7).strokePoints(shape(1).slice(0,6),false);
  g.lineStyle(2,0x211d2b,.85).strokePoints(shape(.84,1).slice(5),false);
  for(const [x,y] of [[-36,-10],[-24,-19],[6,-21],[29,-13],[38,6],[-24,15]]){
    g.lineStyle(1.6,0x241e30,.8).lineBetween(x,y,x*.75,y*.7+2);
  }
  for(const [x,y,h] of [[-34,6,9],[26,12,10],[34,3,7]]){
    g.fillStyle(0x365457).fillPoints([{x:x-3,y},{x,y:y-h},{x:x+4,y:y-2},{x:x+1,y:y+2}],true);
    g.lineStyle(1.6,0x8cccc0,.7).lineBetween(x,y-h,x+1,y-2);
  }
  prop.glow=lightPool(scene,foot.x,foot.y+8,78,36,0x467c79,.48,-.80);
  Object.assign(prop,{view,halfWidth:45,front:foot.y+22,top:foot.y-24});
}

export class Cave extends Phaser.Scene {
  constructor() {
    super('Cave');
  }

  create({ depleted, expedition }) {
    this.viewAngle=undefined;
    this.expedition = expedition;
    this.base = this.scene.get('Planet');
    this.layout = surveyCave(expedition.sector);
    this.lastMapKey='';
    this.enemies = [];
    this.vents = [];
    this.rounds = [];
    this.spores = [];
    this.nextShot = 0;
    this.playerShotAt=-Infinity;
    this.shotFacing=null;
    this.hurtUntil = 0;
    this.returning = false;
    this.health = this.base.health;
    this.time.addEvent({delay:5000,loop:true,callback:()=>this.base.saveProgress?.()});
    this.effects = this.add.graphics().setDepth(19500);
    this.dust = driftingDust(this,true);
    this.radar = this.add.graphics().setScrollFactor(0).setDepth(20000);
    const firePress=p=>{if(isPrimaryPress(p))this.fire(p);};
    this.input.on('pointerdown',firePress);
    this.events.once('shutdown',()=>this.input.off('pointerdown',firePress));
    this.depleted = depleted;
    this.position = { x:this.layout.exit.x, y:this.layout.exit.y-tile };
    this.facing = { x: 0, y: 1 };
    this.mining = null;
    this.lastMinedAt = -Infinity;
    this.veins = [];
    this.drawTerrain();

    this.player = this.add.graphics();
    const foot = this.layout.relief.project(this.position.x, this.position.y);
    placeActor(this.player, foot, this.facing, false, { equipment: null });
    this.surfaceCamera=new SurfaceCameraRig(this.layout.relief);
    const frame=this.surfaceCamera.reset(this.position);
    this.cameraAnchor=this.add.zone(frame.x,frame.y,1,1);
    this.cameras.main.setBackgroundColor('#100f18').centerOn(frame.x,frame.y).startFollow(this.cameraAnchor,false,1,1);
    this.zoom = this.base.zoom ?? 1.5;
    this.heightLens=enableHeightLens(this,this.cameras.main,this.position,this.layout.relief);
    this.cameras.main.setZoom(cameraRenderZoom(this.cameras.main,this.zoom));
    this.input.on('wheel', (_pointer, _objects, _dx, dy) => {
      if (dy) this.zoom = Phaser.Math.Clamp(this.zoom - Math.sign(dy) * 0.12, 0.75, 1.65);
    });

    this.prompt = this.add.text(16, 16, '', {
      fontFamily: 'monospace', fontSize: '15px', color: '#d9efed',
      backgroundColor: '#171824', padding: { x: 9, y: 7 },
    }).setScrollFactor(0).setDepth(20001);
    this.keys = this.input.keyboard.addKeys('W,A,S,D,UP,LEFT,DOWN,RIGHT,T,F');
    bindOrbit(this);
    this.input.keyboard.addCapture(['UP', 'LEFT', 'DOWN', 'RIGHT']);
  }

  drawTerrain() {
    const map = this.layout.grid;
    const isFloor = (x,y) => Boolean(map[y]?.[x] && map[y][x] !== '#');
    const random = randomSource(5409+this.layout.rooms.reduce((n,r)=>n*31+r.x+r.y,0));
    this.caveVfx={fungi:[],exit:null};
    this.caveDecor=[];this.caveDecorSort=null;
    paintCaveMaterial(this,map,tile);
    createCaveWalls(this,null,map,tile);
    for (const [row, line] of map.entries()) {
      for (let column = 0; column < line.length; column++) {
        if (!isFloor(column, row)) continue;
        const x = column * tile;
        const y = row * tile;
        if(line[column]==='.')caveGarden(this,x+32,y+32,random);
        const id = row * line.length + column;
        const pos = centerOf(column,row);
        if(line[column]==='h') {
          this.vents.push({...pos, offset:id*37});
          const brush=this.add.graphics().setDepth(-10);
          brush.orbitAnchor=()=>{
            const p=this.layout.relief.project(pos.x,pos.y);
            brush.setPosition(p.x,p.y);
          };
          brush.orbitAnchor();
          paintVentMouth(brush,{x:0,y:0});
        }
        if (line[column] !== 'c' || this.depleted.has(id)) continue;
        const center = { x: x + tile / 2, y: y + tile / 2 };
        const point = this.layout.relief.project(center.x,center.y);
        const glow = lightPool(this,point.x,point.y,126,73,0x65bcb9,.48,-9);
        this.tweens.add({targets:glow,alpha:{from:.40,to:.59},duration:1700+id%1100,yoyo:true,repeat:-1,ease:'Sine.inOut'});
        glow.once('destroy',()=>this.tweens.killTweensOf(glow));
        const vein = { x: center.x - 16, y: center.y - 16, w: 32, h: 32, kind: 'crystal' };
        createProp(this, vein);
        vein.view.orbitAnchor=()=>{
          const p=this.layout.relief.project(center.x,center.y);
          vein.view.setPosition(p.x,p.y).setDepth(10000+p.y+15);
          glow.setPosition(p.x,p.y);
          fitGroundLight(glow,center.x,center.y,126,this.layout.relief.height);
        };
        vein.view.orbitAnchor();
        this.veins.push({ id, center, view: vein.view, glow });
      }
    }
    const {exit,rooms}=this.layout;
    for(const [i,room] of rooms.entries()){
      if(i<2 || this.expedition.kills.has(i)) continue;
      const home=centerOf(room.x-1,room.y);
      this.enemies.push({...createCaveCreature(home,i),view:this.add.graphics()});
    }
    this.caveVfx.exit=createCaveExit(this,exit);
  }

  leave(rescue) {
    if(this.returning)return;
    this.returning=true;
    const report=rescue?'Аварийный выход из пещеры':'Возвращение на поверхность';
    this.base.health=rescue?55:Math.min(100,this.health+25);
    if(rescue)this.base.position={...SPAWN};
    this.base.zoom=this.zoom;
    this.base.caveReport=report;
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
    this.rounds.push(round);
  }

  hurt(time,amount) {
    if(time<this.hurtUntil || this.returning)return;
    this.hurtUntil=time+950;
    this.health=Math.max(0,this.health-amount);
    this.base.health=Math.max(1,this.health);
    this.mining=null;
    this.cameras.main.flash(130,100,34,40);
    if(!this.health)this.leave(true);
  }

  wildlife(time,dt) {
    drawRounds(this.effects,this.rounds,time,enemy=>{
      if(!this.enemies.includes(enemy))return;
      enemy.flash=time+180;
      if(--enemy.hp>0)return;
      this.expedition.kills.add(enemy.id);
      enemy.view.destroy();
      this.enemies=this.enemies.filter(e=>e!==enemy);
    });
    updateCaveEnvironment(this,time);
    for(const vent of this.vents){
      const state=drawCaveVent(this.effects,vent,time,this.layout);
      if(state.hot&&dist(vent,this.position)<42)this.hurt(time,12);
    }
    for(const e of this.enemies){
      const event=stepCaveCreature(this.layout,this.veins,e,this.position,time,dt*1000);
      if(event.spore)this.spores.push(event.spore);
      if(event.hit)this.hurt(time,17);
      if(e.charge)drawCaveAttack(this.effects,this.layout,e,time,'charge');
      if(e.windup)drawCaveAttack(this.effects,this.layout,e,time,'spore');
      const p=this.layout.relief.project(e.x,e.y);
      const pose=caveCreaturePose(e.view,e,time,time);
      if(caveActorVisible(this,e.view,p))placeActor(e.view,p,null,time<e.flash,pose);
    }
    this.spores=this.spores.filter(spore=>{
      spore.x+=spore.dx*225*dt;
      spore.y+=spore.dy*225*dt;
      if(time>spore.until || !this.layout.open(spore.x,spore.y,3))return false;
      if(dist(spore,this.position)<19){this.hurt(time,13);return false;}
      drawCaveSpore(this.effects,spore,time,this.layout);
      return true;
    });
  }

  drawMap() {
    const col=Math.floor(this.position.x/tile),row=Math.floor(this.position.y/tile);
    const key=[col,row,this.scale.width].join(':');
    if(key===this.lastMapKey)return;
    this.lastMapKey=key;
    const map=this.layout.grid;
    const radar=this.radar.clear();
    const left=this.scale.width-148,top=48;
    const origin=project(54,42);
    const offsetX=68-origin.x,offsetY=10-origin.y;
    radar.fillStyle(0x15141d,.9).fillRect(left-4,top-39,144,99);
    const range=4.5+this.expedition.scanner*1.5;
    for(let y=0;y<map.length;y++)for(let x=0;x<map[y].length;x++){
      if(map[y][x]==='#')continue;
      const id=y*map[y].length+x;
      if(Math.hypot(col-x,row-y)<range)this.expedition.visited.add(id);
      if(!this.expedition.visited.has(id))continue;
      const cell=map[y][x];
      let color=0x465059;
      if(cell==='e')color=0xffbc78;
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
    tick(this.base.units,Math.min(delta,100),this.base.oreCells);
    if(this.base.phase==='wave'){
      this.base.updateCombat(time,delta);
      if(this.base.phase==='lost'){this.returning=true;this.scene.stop();return;}
    }
    const k = this.keys;
    const direction = new Phaser.Math.Vector2(
      Number(k.D.isDown || k.RIGHT.isDown) - Number(k.A.isDown || k.LEFT.isDown),
      Number(k.S.isDown || k.DOWN.isDown) - Number(k.W.isDown || k.UP.isDown),
    );
    const moving = direction.lengthSq() > 0;
    const { x, y } = this.position;
    if (moving) {
      direction.normalize();
      this.facing = { x: direction.x, y: direction.y };
      const groundDirection = unproject(direction.x, direction.y);
      moveActor(this.position,groundDirection,Math.min(delta,50),
        (px,py)=>caveCanStand(this.layout,this.veins,px,py));
      this.mining = null;
    }

    const distance = point => Math.hypot(point.x - this.position.x, point.y - this.position.y);
    const atExit = distance(this.layout.exit) < 55;
    const interact=Phaser.Input.Keyboard.JustDown(k.T);
    this.effects.clear();
    this.dust(time);
    this.wildlife(time,Math.min(delta,50)/1000);
    if(this.returning)return;
    this.drawMap();
    if (interact && atExit) {
      this.leave(false);
      return;
    }

    const vein = this.veins
      .filter(candidate => distance(candidate.center) < mineRange)
      .sort((a, b) => distance(a.center) - distance(b.center))[0];
    if (Phaser.Input.Keyboard.JustDown(k.F) && vein && !moving && !this.mining) {
      const aim = project(vein.center.x - x, vein.center.y - y);
      aim.y+=this.layout.relief.height(x,y)-this.layout.relief.height(vein.center.x,vein.center.y);
      const length = Math.hypot(aim.x, aim.y);
      if (length) this.facing = { x: aim.x / length, y: aim.y / length };
      this.mining = { vein, elapsed: 0 };
    }
    let hint = atExit ? 'T — на поверхность' : vein ? 'F — добыть кристаллы' : 'Выход отмечен тёплым светом';
    if (time - this.lastMinedAt < 1500) hint = 'Добыто 2 кристалла';
    if (this.mining) {
      this.mining.elapsed += Math.min(delta, 50);
      const progress = this.mining.elapsed / mineDuration;
      hint = `Добыча · ${Math.min(100, Math.floor(progress * 100))}%`;
      if (progress >= 1) {
        const mined = this.mining.vein;
        this.depleted.add(mined.id);
        this.veins = this.veins.filter(candidate => candidate !== mined);
        mined.view.destroy();
        mined.glow.destroy();
        gameState.crystal += 2;
        this.lastMinedAt = time;
        this.mining = null;
        hint = 'Добыто 2 кристалла';
      }
    }
    if(atExit)hint='T — вернуться в лагерь';
    const radio=this.base.phase==='wave'?' · База под атакой':'';
    this.prompt.setText("Сектор "+this.expedition.sector+" · Здоровье "+this.health+radio+"\nКристаллы "+gameState.crystal+"\n"+hint);
    const pose=shotPose(this.facing,this.shotFacing,time,this.playerShotAt,carbine.cooldown,Boolean(this.mining));
    placeActor(this.player, this.layout.relief.project(this.position.x, this.position.y), pose.facing, false, {
      occlusion:true,recoil:pose.recoil,equipment: this.mining ? 'drill' : 'carbine', aiming:pose.aiming,
      mining: this.mining?.elapsed / mineDuration,
      moving: this.position.x !== x || this.position.y !== y,
      moveFacing:moving?direction:this.facing,
      time,
    });
    const frame=this.surfaceCamera.update(this.position,delta,this.position.x!==x||this.position.y!==y);
    this.cameraAnchor.setPosition(frame.x,frame.y);
    this.heightLens?.setPosition(this.position,delta,frame.reset);
    if(frame.reset)this.cameras.main.centerOn(frame.x,frame.y);
    updateCaveOcclusion(this,[this.player],delta);
  }
}
