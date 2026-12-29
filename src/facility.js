import {SurfaceCameraRig} from './surface-camera.js';
import Phaser from 'phaser';
import { RADIUS } from './world.js';
import { project, unproject } from './projection.js';
import { ground, createProp, placeActor } from './primitives.js';
import { lightPool } from './atmosphere.js';

const WIDTH = 1440, LENGTH = 1060;
const door = { x: 315, y: 25 };
const start = { x: 315, y: 135 };
const obstacle = { x: 490, y: 300, w: 154, h: 144 };

function canMove(x, y) {
  if (x < RADIUS || y < RADIUS || x > WIDTH - RADIUS || y > LENGTH - RADIUS) return false;
  const cx = Phaser.Math.Clamp(x, obstacle.x, obstacle.x + obstacle.w);
  const cy = Phaser.Math.Clamp(y, obstacle.y, obstacle.y + obstacle.h);
  return (x - cx) ** 2 + (y - cy) ** 2 >= RADIUS ** 2;
}

export class Facility extends Phaser.Scene {
  constructor() { super('Facility'); }

  create({ position } = {}) {
    this.position = { ...(position || start) };
    this.facing = { x: 0, y: 1 };
    ground(this, WIDTH, LENGTH, true);
    const wall = this.add.graphics().setDepth(-1);
    const a = project(0, 0), b = project(WIDTH, 0);
    const face = [a, b, { x: b.x, y: b.y - 146 }, { x: a.x, y: a.y - 146 }];
    wall.fillStyle(0x303743).fillPoints(face, true);
    // Industrial cladding, recessed seams and cables in the fixed projection.
    for(let x=0;x<WIDTH;x+=96){
      const p=project(x,0),q=project(Math.min(WIDTH,x+96),0);
      wall.fillStyle(x%192===0?0x3d4650:0x353b47).fillPoints([p,q,{x:q.x,y:q.y-134},{x:p.x,y:p.y-134}],true);
      wall.lineStyle(3,0x1d2532).lineBetween(p.x,p.y,p.x,p.y-136);
      wall.lineStyle(1,0x738a89,.55).lineBetween(p.x+3,p.y-3,p.x+3,p.y-130);
      wall.fillStyle(0x202934).fillPoints([{x:p.x,y:p.y-25},{x:q.x,y:q.y-25},{x:q.x,y:q.y-11},{x:p.x,y:p.y-11}],true);
      if(x%288===0){
        wall.fillStyle(0x17222a).fillRect(p.x+11,p.y-111,18,8);
        wall.fillStyle(0x8bc4af).fillRect(p.x+14,p.y-109,12,3);
      }
    }
    wall.lineStyle(6,0x171e29).lineBetween(a.x,a.y-140,b.x,b.y-140);
    wall.lineStyle(2,0xa48c73,.8).lineBetween(a.x,a.y-137,b.x,b.y-137);
    const entrance = project(door.x, 0);
    wall.fillStyle(0x191b21).fillRect(entrance.x - 35, entrance.y - 100, 70, 100);
    wall.lineStyle(5,0x70858a).strokeRect(entrance.x-35,entrance.y-100,70,100);
    wall.lineStyle(2,0x91cfbc).strokeRect(entrance.x-30,entrance.y-95,60,95);
    wall.fillStyle(0x46525b).fillRect(entrance.x-25,entrance.y-88,50,80);
    wall.fillStyle(0x202c38).fillRect(entrance.x-22,entrance.y-85,44,74);
    wall.lineStyle(2,0x596f70).lineBetween(entrance.x,entrance.y-85,entrance.x,entrance.y-11);
    for(let n=0;n<5;n++){
      wall.fillStyle(n%2?0x282d34:0xb78a58).fillRect(entrance.x-30+n*12,entrance.y-4,9,4);
    }
    const glow=lightPool(this,entrance.x,entrance.y+9,122,54,0x7dceb8,.75,-.8);
    this.add.text(entrance.x, entrance.y - 120, '[E] На поверхность', { fontFamily: 'monospace', fontSize: '14px', color: '#b7ebd8' }).setOrigin(0.5).setDepth(3001);
    this.cover = createProp(this, { ...obstacle, kind: 'ruin' });
    this.player = this.add.graphics();
    this.creature = this.add.graphics();
    this.keys = this.input.keyboard.addKeys('W,A,S,D,UP,LEFT,DOWN,RIGHT,E,R');
    this.input.keyboard.addCapture(['UP', 'LEFT', 'DOWN', 'RIGHT']);
    this.keys.E.on('down', (_, event) => {
      if (!event.repeat && Phaser.Math.Distance.BetweenPoints(this.position, door) < 100) {
        const planet = this.scene.get('Planet');
        planet.position = { x: 1728, y: 785 };
        this.scene.resume('Planet');
        this.scene.stop();
      }
    });
    this.keys.R.on('down', () => { this.position = { ...start }; });
    this.zoom = 1.5;
    this.input.on('wheel', (_p, _o, _x, dy) => { if (dy) this.zoom = Phaser.Math.Clamp(this.zoom - Math.sign(dy) * 0.12, 0.75, 1.65); });
    const foot = project(this.position.x, this.position.y);
    placeActor(this.player, foot, this.facing,false,{equipment:null});
    this.surfaceCamera=new SurfaceCameraRig(false);
    const frame=this.surfaceCamera.reset(this.position);
    this.cameraAnchor=this.add.zone(frame.x,frame.y,1,1);
    this.cameras.main.setBackgroundColor('#18121f').setZoom(this.zoom).centerOn(frame.x,frame.y).startFollow(this.cameraAnchor,false,1,1);
  }

  update(time, delta) {
    const k = this.keys;
    const dx = Number(k.D.isDown || k.RIGHT.isDown) - Number(k.A.isDown || k.LEFT.isDown);
    const dy = Number(k.S.isDown || k.DOWN.isDown) - Number(k.W.isDown || k.UP.isDown);
    const { x, y } = this.position;
    if (dx || dy) {
      const length = Math.hypot(dx, dy);
      this.facing = { x: dx / length, y: dy / length };
      const direction = unproject(dx / length, dy / length);
      const step = 245 * Math.min(delta, 50) / 1000;
      if (canMove(x + direction.x * step, y)) this.position.x += direction.x * step;
      if (canMove(this.position.x, y + direction.y * step)) this.position.y += direction.y * step;
    }
    const foot = project(this.position.x, this.position.y);
    placeActor(this.player, foot, this.facing, false, { equipment:null, moving: this.position.x !== x || this.position.y !== y, time });
    const frame=this.surfaceCamera.update(this.position,delta,this.position.x!==x||this.position.y!==y);
    this.cameraAnchor.setPosition(frame.x,frame.y);
    if(frame.reset)this.cameras.main.centerOn(frame.x,frame.y);
    this.cover.setAlpha(foot.y < this.cover.y && Math.abs(foot.x - this.cover.x) < 110 ? 0.4 : 1);
    const enemy = project(805 + 85 * Math.sin(time / 1400), 330 + 45 * Math.cos(time / 1400));
    placeActor(this.creature, enemy, null, false, { time, moving:true, direction: project(Math.cos(time / 1400), -Math.sin(time / 1400)) });
    this.cameras.main.setZoom(Phaser.Math.Linear(this.cameras.main.zoom, this.zoom, 1 - Math.exp(-delta / 165)));
  }
}
