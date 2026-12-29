import Phaser from 'phaser';
import { moveActor } from '../../shared/simulation/world.js';
import { canMoveInFacility, FACILITY } from '../../shared/simulation/facility.js';
import { project, unproject } from '../../shared/simulation/projection.js';
import { ground, createProp, placeActor } from './primitives.js';

const { width: WIDTH, length: LENGTH, door, start, obstacle, surfaceReturn } = FACILITY;

export function drawFacility(scene) {
  ground(scene, WIDTH, LENGTH, true);
  const wall = scene.add.graphics().setDepth(-1);
  const a = project(0, 0), b = project(WIDTH, 0);
  const face = [a, b, { x: b.x, y: b.y - 146 }, { x: a.x, y: a.y - 146 }];
  wall.fillStyle(0x332839).fillPoints(face, true);
  const entrance = project(door.x, 0);
  wall.fillStyle(0x191b21).fillRect(entrance.x - 35, entrance.y - 100, 70, 100);
  wall.lineStyle(3, 0x8db5a8).strokeRect(entrance.x - 35, entrance.y - 100, 70, 100);
  scene.add.text(entrance.x, entrance.y - 120, '[E] На поверхность', { fontFamily: 'monospace', fontSize: '14px', color: '#b7ebd8' }).setOrigin(0.5).setDepth(3001);
  return createProp(scene, { ...obstacle, kind: 'ruin' });
}

export function drawFacilityCreature(view, time) {
  const enemy = project(805 + 85 * Math.sin(time / 1400), 330 + 45 * Math.cos(time / 1400));
  placeActor(view, enemy, null, false, { time, moving:true, direction: project(Math.cos(time / 1400), -Math.sin(time / 1400)) });
}

export class Facility extends Phaser.Scene {
  constructor() { super('Facility'); }

  create({ position } = {}) {
    this.position = { ...(position || start) };
    this.facing = { x: 0, y: 1 };
    this.cover = drawFacility(this);
    this.player = this.add.graphics();
    this.creature = this.add.graphics();
    this.keys = this.input.keyboard.addKeys('W,A,S,D,UP,LEFT,DOWN,RIGHT,E,R');
    this.input.keyboard.addCapture(['UP', 'LEFT', 'DOWN', 'RIGHT']);
    this.keys.E.on('down', (_, event) => {
      if (!event.repeat && Phaser.Math.Distance.BetweenPoints(this.position, door) < 100) {
        const planet = this.scene.get('Planet');
        planet.position = { ...surfaceReturn };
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
      moveActor(this.position, direction, Math.min(delta, 50), canMoveInFacility);
    }
    const foot = project(this.position.x, this.position.y);
    placeActor(this.player, foot, this.facing, false, { equipment:null, moving: this.position.x !== x || this.position.y !== y, time });
    this.cover.setAlpha(foot.y < this.cover.y && Math.abs(foot.x - this.cover.x) < 110 ? 0.4 : 1);
    drawFacilityCreature(this.creature, time);
    this.cameras.main.setZoom(Phaser.Math.Linear(this.cameras.main.zoom, this.zoom, 1 - Math.exp(-delta / 105)));
  }
}
