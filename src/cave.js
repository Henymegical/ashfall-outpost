import Phaser from 'phaser';
import { PixelBrush } from './pixel-brush.js';
import { footprint, project, unproject } from './projection.js';
import { createProp, placeActor } from './primitives.js';
import { gameState, randomSource, RADIUS } from './world.js';

export const caveMouth = { x: 768, y: 736, w: 64, h: 32, kind: 'cave' };
export const caveEntry = { x: 800, y: 800 };
export const caveEntryRange = 62;

const tile = 64;
const map = [
  '###############',
  '#########..c.##',
  '########......#',
  '########.....c#',
  '#########...###',
  '#########..####',
  '##..c.###..####',
  '#......#..#####',
  '#.........#####',
  '##.......######',
  '##...##########',
  '###e###########',
  '###############',
];
const exit = { x: 3.5 * tile, y: 11.5 * tile };
const start = { x: exit.x, y: exit.y - tile };
const mineRange = 48;
const mineDuration = 1100;

function isFloor(column, row) {
  const cell = map[row]?.[column];
  return cell !== undefined && cell !== '#';
}

function canWalk(x, y) {
  for (let row = Math.floor((y - RADIUS) / tile); row <= Math.floor((y + RADIUS) / tile); row++) {
    for (let column = Math.floor((x - RADIUS) / tile); column <= Math.floor((x + RADIUS) / tile); column++) {
      if (isFloor(column, row)) continue;
      const closestX = Phaser.Math.Clamp(x, column * tile, (column + 1) * tile);
      const closestY = Phaser.Math.Clamp(y, row * tile, (row + 1) * tile);
      if (Math.hypot(x - closestX, y - closestY) < RADIUS) return false;
    }
  }
  return true;
}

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

  create({ depleted }) {
    this.depleted = depleted;
    this.position = { ...start };
    this.facing = { x: 0, y: 1 };
    this.mining = null;
    this.lastMinedAt = -Infinity;
    this.veins = [];
    this.drawTerrain();

    this.player = this.add.graphics();
    const foot = project(start.x, start.y);
    placeActor(this.player, foot, this.facing, false, { equipment: null });
    this.cameras.main.setBackgroundColor('#100f18').centerOn(foot.x, foot.y).startFollow(this.player);

    this.prompt = this.add.text(16, 16, '', {
      fontFamily: 'monospace', fontSize: '15px', color: '#d9efed',
      backgroundColor: '#171824', padding: { x: 9, y: 7 },
    }).setScrollFactor(0).setDepth(20001);
    this.keys = this.input.keyboard.addKeys('W,A,S,D,UP,LEFT,DOWN,RIGHT,E,F');
    this.input.keyboard.addCapture(['UP', 'LEFT', 'DOWN', 'RIGHT']);
  }

  drawTerrain() {
    const brush = new PixelBrush(this.add.graphics().setDepth(-10));
    const random = randomSource(5409);
    const floorColors = [0x272736, 0x292938, 0x2b2a3a];
    for (const [row, line] of map.entries()) {
      for (let column = 0; column < line.length; column++) {
        if (!isFloor(column, row)) continue;
        const x = column * tile;
        const y = row * tile;
        const corners = footprint(x, y, tile, tile);
        brush.fillStyle(floorColors[Math.floor(random() * floorColors.length)]).fillPoints(corners);
        for (let i = 0; i < 7; i++) {
          const fleck = project(x + random() * tile, y + random() * tile);
          brush.fillStyle(i % 2 ? 0x363449 : 0x1d1d2b).fillRect(fleck.x, fleck.y, 3 + random() * 5, 2);
        }
        const edges = [[0, -1], [1, 0], [0, 1], [-1, 0]];
        for (const [index, [dx, dy]] of edges.entries()) {
          if (isFloor(column + dx, row + dy)) continue;
          const a = corners[index];
          const b = corners[(index + 1) % corners.length];
          brush.lineStyle(3, 0x51465f).lineBetween(a.x, a.y, b.x, b.y);
        }
        const id = row * line.length + column;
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
    const point = project(exit.x, exit.y);
    brush.fillStyle(0xd59f6b, 0.26).fillEllipse(point.x, point.y, 58, 31);
    brush.fillStyle(0xffc48a, 0.85).fillEllipse(point.x, point.y, 15, 8);
  }

  update(time, delta) {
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
      if (canWalk(nextX, y)) this.position.x = nextX;
      if (canWalk(this.position.x, nextY)) this.position.y = nextY;
      this.mining = null;
    }

    const distance = point => Math.hypot(point.x - this.position.x, point.y - this.position.y);
    const atExit = distance(exit) < 48;
    if (Phaser.Input.Keyboard.JustDown(k.E) && atExit) {
      this.scene.stop();
      this.scene.resume('Planet');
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
    this.prompt.setText(`Пещера · Кристаллы в рюкзаке: ${gameState.crystal}\n${hint}`);
    placeActor(this.player, project(this.position.x, this.position.y), this.facing, false, {
      equipment: this.mining ? 'drill' : null,
      mining: this.mining?.elapsed / mineDuration,
      moving: this.position.x !== x || this.position.y !== y,
      time,
    });
  }
}
