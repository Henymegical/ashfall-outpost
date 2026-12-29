import Phaser from 'phaser';
import { PixelBrush } from './pixel-brush.js';
import { surveyCave, TILE as tile, centerOf } from './cave-layout.js';
import { driftingDust, trailBeacon } from './atmosphere.js';
import { launchRound, drawRounds, carbine } from './projectiles.js';
import { footprint, project, unproject } from './projection.js';
import { createProp, placeActor } from './primitives.js';
import { gameState, randomSource, SPAWN } from './world.js';
import { tick } from './factory.js';

export const caveMouth = { x: 768, y: 736, w: 64, h: 32, kind: 'cave' };
export const caveEntry = { x: 800, y: 800 };
export const caveEntryRange = 62;

const mineRange = 56;
const mineDuration = 1100;
const dist = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);

export function drawCaveMouth(scene, prop) {
  const foot = project(prop.x + prop.w / 2, prop.y + prop.h);
  const view = scene.add.graphics({ x: foot.x, y: foot.y }).setDepth(10000 + foot.y + 8);
  const brush = new PixelBrush(view);
  brush.fillStyle(0x15141d, 0.8).fillEllipse(0, 0, 87, 30);
  brush.fillStyle(0x40394b).fillPoints([
    { x: -40, y: 2 }, { x: -35, y: -27 }, { x: -22, y: -47 },
    { x: 2, y: -56 }, { x: 27, y: -45 }, { x: 40, y: -23 }, { x: 40, y: 3 },
  ]);
  brush.fillStyle(0x60546a).fillPoints([
    { x: -35, y: -27 }, { x: -22, y: -47 }, { x: 2, y: -56 },
    { x: 27, y: -45 }, { x: 7, y: -43 }, { x: -16, y: -35 },
  ]);
  brush.fillStyle(0x100f19).fillPoints([
    { x: -24, y: 1 }, { x: -19, y: -22 }, { x: -7, y: -34 },
    { x: 12, y: -36 }, { x: 24, y: -25 }, { x: 28, y: -3 }, { x: 10, y: 7 },
  ]);
  brush.fillStyle(0x72aca8).fillRect(-33, -10, 4, 9);
  brush.fillRect(31, -8, 4, 6);
  Object.assign(prop, { view, halfWidth: 42, front: foot.y + 8, top: foot.y - 56 });
}

export class Cave extends Phaser.Scene {
  constructor() {
    super('Cave');
  }

  create({ depleted, expedition }) {
    this.expedition = expedition;
    this.base = this.scene.get('Planet');
    this.layout = surveyCave(expedition.sector);
    this.samples = new Set(expedition.signals);
    this.lastMapKey='';
    this.enemies = [];
    this.beacons = [];
    this.vents = [];
    this.rounds = [];
    this.spores = [];
    this.nextShot = 0;
    this.hurtUntil = 0;
    this.returning = false;
    this.health = this.base.health;
    this.effects = this.add.graphics().setDepth(19500);
    this.dust = driftingDust(this,true);
    this.radar = this.add.graphics().setScrollFactor(0).setDepth(20000);
    this.input.on('pointerdown',p=>{ if(p.leftButtonDown()) this.fire(p); });
    this.depleted = depleted;
    this.position = { x:this.layout.exit.x, y:this.layout.exit.y-tile };
    this.facing = { x: 0, y: 1 };
    this.mining = null;
    this.lastMinedAt = -Infinity;
    this.veins = [];
    this.drawTerrain();

    this.player = this.add.graphics();
    const foot = project(this.position.x, this.position.y);
    placeActor(this.player, foot, this.facing, false, { equipment: null });
    this.cameras.main.setBackgroundColor('#100f18').centerOn(foot.x, foot.y).startFollow(this.player);
    this.zoom = this.base.zoom ?? 1.5;
    this.cameras.main.setZoom(this.zoom);
    this.input.on('wheel', (_pointer, _objects, _dx, dy) => {
      if (dy) this.zoom = Phaser.Math.Clamp(this.zoom - Math.sign(dy) * 0.12, 0.75, 1.65);
    });

    this.prompt = this.add.text(16, 16, '', {
      fontFamily: 'monospace', fontSize: '15px', color: '#d9efed',
      backgroundColor: '#171824', padding: { x: 9, y: 7 },
    }).setScrollFactor(0).setDepth(20001);
    this.keys = this.input.keyboard.addKeys('W,A,S,D,UP,LEFT,DOWN,RIGHT,E,F');
    this.input.keyboard.addCapture(['UP', 'LEFT', 'DOWN', 'RIGHT']);
  }

  drawTerrain() {
    const terrain = this.add.graphics();
    const brush = terrain;
    const map = this.layout.grid;
    const isFloor = (x,y) => Boolean(map[y]?.[x] && map[y][x] !== '#');
    const random = randomSource(5409);
    const floorColors = [0x292731, 0x2c2933, 0x2e2b35, 0x302d37];
    // Draw the whole floor before its edges, so neighboring tiles cannot cover a wall.
    for (const [row, line] of map.entries()) {
      for (let column = 0; column < line.length; column++) {
        if (!isFloor(column, row)) continue;
        const x = column * tile, y = row * tile;
        const cold = row < 12;
        const color = cold ? [0x26373a,0x293a3c,0x2b3c3e][Math.floor(random()*3)]
          : floorColors[Math.floor(random()*floorColors.length)];
        brush.fillStyle(color).fillPoints(footprint(x,y,tile,tile),true);
        for(let i=0;i<5;i++){
          const p=project(x+random()*tile,y+random()*tile);
          brush.fillStyle(cold?0x18272b:0x1b1922,.26).fillEllipse(p.x,p.y,8+random()*20,2+random()*5);
        }
        for(let i=0;i<4;i++){
          const p=project(x+random()*tile,y+random()*tile);
          brush.fillStyle(cold?0x627b75:0x786770,.38).fillRect(p.x,p.y,2+random()*3,1.5);
        }
      }
    }
    for (const [row, line] of map.entries()) {
      for (let column = 0; column < line.length; column++) {
        if (!isFloor(column, row)) continue;
        const x = column * tile;
        const y = row * tile;
        const corners = footprint(x, y, tile, tile);
        const mid = project(x+32,y+32);
        if(random()<.12 && line[column]==='.'){
          const cold=row<13;
          const px=mid.x+(random()-.5)*18, py=mid.y+(random()-.5)*8;
          brush.fillStyle(0x141b20,.5).fillEllipse(px,py,36,13);
          brush.fillStyle(cold?0x6cb6aa:0xd08b9e,.05).fillEllipse(px,py-5,53,28);
          for(let n=0;n<3;n++){
            const cx=px+(n-1)*8+(random()-.5)*3,cy=py+(random()-.5)*5;
            const h=7+random()*6, w=8+random()*5;
            brush.fillStyle(0x24232b).fillRect(cx-2,cy-h+2,4,h);
            brush.fillStyle(cold?0x8ba9a0:0xb19a9e).fillRect(cx-1,cy-h+2,2,h-2);
            brush.fillStyle(cold?0x304e50:0x553b4b).fillEllipse(cx,cy-h,w+3,7);
            brush.fillStyle(cold?0x6aaca0:0xb97790).fillEllipse(cx,cy-h-2,w,6);
            brush.fillStyle(cold?0xa0d4bd:0xe4abb4,.8).fillRect(cx-w*.25,cy-h-4,Math.max(2,w*.35),1.5);
          }
        }
        for(let n=0;n<3;n++) {
          const px=mid.x+(random()-.5)*47, py=mid.y+(random()-.5)*23;
          brush.fillStyle(0x100f19,.19).fillEllipse(px,py,12+random()*22,3+random()*5);
        }
        for (let i = 0; i < 7; i++) {
          const fleck = project(x + random() * tile, y + random() * tile);
          brush.fillStyle(i % 2 ? 0x363449 : 0x1d1d2b).fillRect(fleck.x, fleck.y, 3 + random() * 5, 2);
        }
        const edges = [[0, -1], [1, 0], [0, 1], [-1, 0]];
        for (const [index, [dx, dy]] of edges.entries()) {
          if (isFloor(column + dx, row + dy)) continue;
          const a = corners[index];
          const b = corners[(index + 1) % corners.length];
          const outward = project(dx*14,dy*14);
          const topA={x:a.x+outward.x,y:a.y+outward.y-25};
          const topB={x:b.x+outward.x,y:b.y+outward.y-25};
          const interpolate=(p,q,t)=>({x:p.x+(q.x-p.x)*t,y:p.y+(q.y-p.y)*t});
          brush.lineStyle(8,0x12141d,.65).lineBetween(a.x,a.y,b.x,b.y);
          brush.fillStyle(row<12?0x344749:0x403842).fillPoints([a,b,topB,topA],true);
          brush.fillStyle(row<12?0x26383c:0x2b2934).fillPoints([
            a,b,interpolate(b,topB,.45),interpolate(a,topA,.45),
          ],true);
          brush.lineStyle(2,row<12?0x6b8980:0x806d76,.75).lineBetween(topA.x,topA.y,topB.x,topB.y);
          for(let n=0;n<3;n++){
            const t=(n+.25+random()*.35)/3;
            const bottom=interpolate(a,b,t),upper=interpolate(topA,topB,t);
            const middle=interpolate(bottom,upper,.35+random()*.25);
            brush.lineStyle(1.5,0x191c25,.7).lineBetween(bottom.x,bottom.y,middle.x,middle.y);
            brush.lineBetween(middle.x,middle.y,upper.x+3,upper.y+5);
          }
          if(random()<.22){
            const p=interpolate(topA,topB,.25+random()*.5);
            brush.fillStyle(row<12?0x79a89c:0xa87a8e,.8).fillTriangle(p.x-3,p.y+2,p.x+4,p.y+2,p.x+1,p.y-7-random()*5);
          }
        }
        const id = row * line.length + column;
        const pos = centerOf(column,row);
        if(line[column]==='s'){
          trailBeacon(this,pos.x,pos.y);
          brush.lineStyle(2,0x989566).strokeEllipse(mid.x,mid.y,60,35);
          brush.fillStyle(0xdac78d).fillTriangle(mid.x+18,mid.y+4,mid.x+25,mid.y+7,mid.x+17,mid.y+10);
          this.beacons.push({ ...pos,id });
        }
        if(line[column]==='h') {
          this.vents.push({...pos, offset:id*37});
          brush.fillStyle(0x15141d).fillEllipse(mid.x,mid.y,62,28);
        }
        if (line[column] !== 'c' || this.depleted.has(id)) continue;
        const center = { x: x + tile / 2, y: y + tile / 2 };
        const point = project(center.x, center.y);
        const glow = this.add.graphics().setDepth(-9);
        glow.fillStyle(0x65bcb9, 0.10).fillEllipse(point.x, point.y, 86, 47);
        glow.fillStyle(0x65bcb9, 0.13).fillEllipse(point.x, point.y, 55, 30);
        const vein = { x: center.x - 16, y: center.y - 16, w: 32, h: 32, kind: 'crystal' };
        createProp(this, vein);
        this.veins.push({ id, center, view: vein.view, glow });
      }
    }
    const {exit,rooms}=this.layout;
    for(const [i,room] of rooms.entries()){
      if(i<2 || this.expedition.kills.has(i)) continue;
      const home=centerOf(room.x-1,room.y);
      this.enemies.push({...home,home,id:i,hp:3,charge:0,recover:0,heading:{x:1,y:0},view:this.add.graphics()});
    }
    const point = project(exit.x, exit.y);
    trailBeacon(this,exit.x,exit.y);
    // Bake static strata once, including tiles above projected screen Y zero.
    brush.fillStyle(0xd59f6b, 0.26).fillEllipse(point.x, point.y, 58, 31);
    brush.fillStyle(0xffc48a, 0.85).fillEllipse(point.x, point.y, 15, 8);
    const bounds=footprint(0,0,map[0].length*tile,map.length*tile);
    const top=Math.floor(Math.min(...bounds.map(p=>p.y)))-80;
    const bottom=Math.ceil(Math.max(...bounds.map(p=>p.y)))+64;
    const width=Math.ceil(Math.max(...bounds.map(p=>p.x)))+64;
    this.add.renderTexture(-32,top,width,bottom-top).setOrigin(0).setDepth(-10).draw(terrain,32,-top);
    terrain.destroy();
  }

  leave(rescue) {
    if(this.returning)return;
    this.returning=true;
    const trip=this.expedition;
    let reward=0;
    if(!rescue)for(const id of this.samples){
      if(trip.signals.has(id))continue;
      trip.signals.add(id);
      reward+=2;
    }
    gameState.metal+=reward;
    let report=rescue?'Аварийный подъём · записи этой вылазки потеряны':`Лагерь · получено слитков за разведку: ${reward}`;
    if(trip.signals.size===3){
      trip.sector++;
      trip.signals.clear();
      trip.kills.clear();
      trip.visited.clear();
      this.depleted.clear();
      report=`Карта восстановлена · открыт сектор ${trip.sector}`;
    }
    this.base.health=rescue?55:Math.min(100,this.health+25);
    if(rescue)this.base.position={...SPAWN};
    this.base.caveReport=report;
    this.scene.stop();
    this.scene.resume('Planet');
  }

  fire(pointer) {
    const time=this.time.now;
    if(this.returning || time<this.nextShot)return;
    this.nextShot=time+carbine.cooldown;
    this.mining=null;
    const foot=project(this.position.x,this.position.y);
    const aim=this.cameras.main.getWorldPoint(pointer.x,pointer.y);
    const origin={x:foot.x,y:foot.y-16};
    const angle=Math.atan2(aim.y-origin.y,aim.x-origin.x);
    this.facing={x:Math.cos(angle),y:Math.sin(angle)};
    let end=origin, hit=null;
    for(let n=4;n<=carbine.range;n+=4){
      const point={x:origin.x+n*this.facing.x,y:origin.y+n*this.facing.y};
      const world=unproject(point.x,point.y+16);
      if(!this.layout.open(world.x,world.y,2))break;
      end=point;
      hit=this.enemies.find(enemy=>{
        const p=project(enemy.x,enemy.y);
        return Math.hypot(point.x-p.x,point.y-p.y+9)<13;
      });
      if(hit)break;
    }
    this.rounds.push(launchRound(origin,end,time,'player',hit));
  }

  hurt(time,amount) {
    if(time<this.hurtUntil || this.returning)return;
    this.hurtUntil=time+950;
    this.health=Math.max(0,this.health-amount);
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
    for(const vent of this.vents){
      const phase=((time+vent.offset)%4500)/4500;
      const p=project(vent.x,vent.y);
      const hot=phase>.72;
      this.effects.lineStyle(2,hot?0xe99c80:0xa2929d,.35+phase*.5).strokeEllipse(p.x,p.y,85,58);
      for(let i=0;i<8;i++){
        const t=(phase*3+i/8)%1;
        this.effects.fillStyle(hot?0xe99c80:0x83a1a0,(1-t)*(hot?.6:.18))
          .fillEllipse(p.x+Math.sin(i*9+t)*27,p.y-t*(hot?42:16),8+t*12,4+t*8);
      }
      if(hot && dist(vent,this.position)<42)this.hurt(time,12);
    }
    for(const e of this.enemies){
      const range=dist(e,this.position);
      const target=range<300?this.position:{
        x:e.home.x+Math.cos(time/2100+e.id)*36,y:e.home.y+Math.sin(time/2300+e.id)*28,
      };
      let speed=range<300?92:34;
      if(e.id===3 || e.id===6){
        const head=project(e.x,e.y);
        const ready=range<290 && time>=e.recover;
        if(ready && !e.windup){
          e.windup=time+850;
          e.aim={x:(this.position.x-e.x)/Math.max(1,range),y:(this.position.y-e.y)/Math.max(1,range)};
        }
        this.effects.fillStyle(0xafdfab,e.windup?.9:.45).fillEllipse(head.x,head.y-12,e.windup?16:9,7);
        if(e.windup){
          const end=project(e.x+e.aim.x*80,e.y+e.aim.y*80);
          this.effects.lineStyle(2,0xa6c88c,.55).lineBetween(head.x,head.y-9,end.x,end.y-9);
          if(time>=e.windup){
            this.spores.push({x:e.x,y:e.y,dx:e.aim.x,dy:e.aim.y,until:time+1700});
            e.windup=0;
            e.recover=time+2100;
          }
        }
        placeActor(e.view,head,null,time<e.flash,{time,direction:project(target.x-e.x,target.y-e.y),moving:false,attack:e.windup?1:0});
        continue;
      }
      if(!e.charge && time>=e.recover && range<104){
        e.charge=time+520;
        const d=Math.max(1,range);
        e.heading={x:(target.x-e.x)/d,y:(target.y-e.y)/d};
      }
      if(e.charge){
        speed=time<e.charge?0:345;
        if(time<e.charge){
          const a=project(e.x,e.y),b=project(e.x+e.heading.x*90,e.y+e.heading.y*90);
          this.effects.lineStyle(2,0xed9b75,.8).lineBetween(a.x,a.y,b.x,b.y);
        }else if(range<30)this.hurt(time,17);
        if(time>e.charge+280){e.charge=0;e.recover=time+950;}
      }else{
        const d=Math.max(1,dist(e,target));
        e.heading={x:(target.x-e.x)/d,y:(target.y-e.y)/d};
        if(time<e.recover)speed=0;
      }
      const nx=e.x+e.heading.x*speed*dt,ny=e.y+e.heading.y*speed*dt;
      if(this.layout.open(nx,e.y))e.x=nx;
      if(this.layout.open(e.x,ny))e.y=ny;
      placeActor(e.view,project(e.x,e.y),null,time<e.flash,{
        time,moving:speed>0,direction:project(e.heading.x,e.heading.y),attack:e.charge?1:0,
      });
    }
    this.spores=this.spores.filter(spore=>{
      spore.x+=spore.dx*225*dt;
      spore.y+=spore.dy*225*dt;
      if(time>spore.until || !this.layout.open(spore.x,spore.y,3))return false;
      if(dist(spore,this.position)<19){this.hurt(time,13);return false;}
      const p=project(spore.x,spore.y);
      this.effects.fillStyle(0xa6de95,.25).fillCircle(p.x,p.y-9,8);
      this.effects.fillStyle(0xc8ffc1).fillCircle(p.x,p.y-9,3);
      return true;
    });
  }

  drawMap() {
    const col=Math.floor(this.position.x/tile),row=Math.floor(this.position.y/tile);
    const key=[col,row,this.samples.size,this.scale.width].join(':');
    if(key===this.lastMapKey)return;
    this.lastMapKey=key;
    const map=this.layout.grid;
    const radar=this.radar.clear();
    const left=this.scale.width-148,top=48;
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
      if(cell==='s')color=this.samples.has(id)?0x74c798:0xffe6a1;
      const p=project(x*3,y*3);
      radar.fillStyle(color).fillRect(left+p.x,top+p.y,3,3);
    }
    const here=project(col*3,row*3);
    radar.fillStyle(0xbaffef).fillRect(left+here.x-1,top+here.y-1,5,5);
  }

  update(time, delta) {
    if(this.returning)return;
    const camera=this.cameras.main;
    camera.setZoom(Phaser.Math.Linear(camera.zoom,this.zoom,1-Math.exp(-delta/105)));
    const inverseZoom=1/camera.zoom;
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
      const step = 245 * Math.min(delta, 50) / 1000;
      const nextX = x + groundDirection.x * step;
      const nextY = y + groundDirection.y * step;
      if (this.layout.open(nextX, y)) this.position.x = nextX;
      if (this.layout.open(this.position.x, nextY)) this.position.y = nextY;
      this.mining = null;
    }

    const pointer=this.input.activePointer;
    if(!this.mining && pointer.withinGame){
      const target=this.cameras.main.getWorldPoint(pointer.x,pointer.y);
      const foot=project(this.position.x,this.position.y);
      const dx=target.x-foot.x,dy=target.y-foot.y+16,len=Math.hypot(dx,dy);
      if(len>1)this.facing={x:dx/len,y:dy/len};
    }
    if(pointer.leftButtonDown())this.fire(pointer);
    const distance = point => Math.hypot(point.x - this.position.x, point.y - this.position.y);
    const atExit = distance(this.layout.exit) < 55;
    const beacon=this.beacons.find(b=>distance(b)<57);
    const interact=Phaser.Input.Keyboard.JustDown(k.E);
    if(interact && beacon) this.samples.add(beacon.id);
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
      const length = Math.hypot(aim.x, aim.y);
      if (length) this.facing = { x: aim.x / length, y: aim.y / length };
      this.mining = { vein, elapsed: 0 };
    }
    let hint = atExit ? 'E — на поверхность' : vein ? 'F — добыть кристаллы' : 'Выход отмечен тёплым светом';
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
    if(beacon)hint=this.samples.has(beacon.id)?'Сигнал записан · доставь записи в лагерь':'E — считать сигнал';
    if(atExit)hint='E — вернуться в лагерь';
    const radio=this.base.phase==='wave'?' · База под атакой':'';
    this.prompt.setText(`СЕКТОР ${this.expedition.sector}  ·  Здоровье ${this.health}${radio}\nСигналы ${this.samples.size}/3  ·  Кристаллы ${gameState.crystal}\n${hint}`);
    placeActor(this.player, project(this.position.x, this.position.y), this.facing, false, {
      equipment: this.mining ? 'drill' : 'carbine', aiming: !this.mining,
      mining: this.mining?.elapsed / mineDuration,
      moving: this.position.x !== x || this.position.y !== y,
      moveFacing:moving?direction:this.facing,
      time,
    });
  }
}
