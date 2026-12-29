import Phaser from 'phaser';
import { RADIUS } from './world.js';
import { project, unproject } from './projection.js';
import { ground, createProp, placeActor } from './primitives.js';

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
    wall.fillStyle(0x332839).fillPoints(face, true);
    const entrance = project(door.x, 0);
    wall.fillStyle(0x191b21).fillRect(entrance.x - 35, entrance.y - 100, 70, 100);
    wall.lineStyle(3, 0x8db5a8).strokeRect(entrance.x - 35, entrance.y - 100, 70, 100);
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
    this.cameras.main.setBackgroundColor('#18121f').setZoom(this.zoom).centerOn(foot.x, foot.y).startFollow(this.player);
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
    this.cover.setAlpha(foot.y < this.cover.y && Math.abs(foot.x - this.cover.x) < 110 ? 0.4 : 1);
    const enemy = project(805 + 85 * Math.sin(time / 1400), 330 + 45 * Math.cos(time / 1400));
    placeActor(this.creature, enemy, null, false, { time, moving:true, direction: project(Math.cos(time / 1400), -Math.sin(time / 1400)) });
    this.cameras.main.setZoom(Phaser.Math.Linear(this.cameras.main.zoom, this.zoom, 1 - Math.exp(-delta / 105)));
  }
}
