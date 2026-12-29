import Phaser from 'phaser';
import { footprint, project } from './projection.js';

export function ground(scene, width, height, indoors = false) {
  scene.add.graphics().setDepth(-3).fillStyle(indoors ? 0x262534 : 0x302634)
    .fillPoints(footprint(0, 0, width, height), true);
}

const heights = { relay: 42, machine: 24, drill: 18, turret: 18, ruin: 54, rock: 10, tree: 23, crystal: 16, deposit: 0 };
const colors = { relay: 0x98717a, machine: 0x796071, drill: 0x417d83, turret: 0x966049,
  ruin: 0x675873, rock: 0x594855, tree: 0x67405c, crystal: 0xab4464, deposit: 0x347179 };

export function createProp(scene, prop) {
  const { x, y, w, h, kind } = prop;
  const center = project(x + w / 2, y + h / 2);
  const base = footprint(-w / 2, -h / 2, w, h);
  const top = base.map(p => ({ x: p.x, y: p.y - heights[kind] }));
  const g = scene.add.graphics().setPosition(center.x, center.y);
  prop.view = g;
  prop.front = center.y + base[3].y;
  prop.top = center.y + top[1].y;
  prop.halfWidth = base[2].x;
  g.setDepth(kind === 'deposit' ? -2 : 10000 + prop.front);
  if (kind !== 'deposit') {
    g.fillStyle(0x211c29).fillPoints([base[0], top[0], top[3], base[3]], true);
    g.fillStyle(0x453544).fillPoints([base[2], top[2], top[3], base[3]], true);
  }
  g.fillStyle(colors[kind]).fillPoints(top, true);
  g.lineStyle(1, kind === 'deposit' ? 0x8be4dd : 0x191521).strokePoints(top, true);
  if (['relay', 'machine', 'drill', 'turret'].includes(kind)) {
    const area = new Phaser.Geom.Polygon([top[0], top[1], top[2], base[2], base[3], base[0]]);
    g.setInteractive(area, Phaser.Geom.Polygon.Contains);
  }
  return g;
}

export function paintEquipment(prop, angle = 0) {
  const { kind, view } = prop;
  const y = -heights[kind];
  const color = prop.powered ? 0xffcf80 : 0x352738;
  // The marker is a separate shape so aiming doesn't rebuild the foundation.
  const g = prop.marker ??= view.scene.add.graphics().setPosition(view.x, view.y + y).setDepth(view.depth + 0.1);
  g.clear().fillStyle(color).lineStyle(4, color);
  if (kind === 'relay') g.strokeCircle(0, 0, 19).fillCircle(0, 0, 9);
  if (kind === 'machine') for (const x of [-10, 0, 10]) g.fillRect(x - 2, -8, 5, 16);
  if (kind === 'drill') g.fillTriangle(-10, -7, 10, -7, 0, 9);
  if (kind === 'turret') g.fillCircle(0, 0, 10).lineBetween(0, 0, 27 * Math.cos(angle), 27 * Math.sin(angle));
}

export function placeActor(view, foot, facing, hit = false) {
  view.setPosition(foot.x, foot.y).setDepth(10000 + foot.y + 0.01).clear();
  if (facing) {
    view.lineStyle(5, 0xffbd73).lineBetween(0, -13, facing.x * 22, -13 + facing.y * 22);
    view.fillStyle(0xfde5c7).fillCircle(0, -13, 12);
    view.fillStyle(0x432d3b).fillCircle(facing.x * 6, -13 + facing.y * 6, 4);
  } else {
    view.fillStyle(hit ? 0xffffff : 0xef5168).fillTriangle(0, -26, -14, -2, 14, -2);
  }
}
