import { RADIUS } from './world.js';

export const FACILITY = {
  width: 1440,
  length: 1060,
  door: { x: 315, y: 25 },
  start: { x: 315, y: 135 },
  obstacle: { x: 490, y: 300, w: 154, h: 144 },
  entrance: { x: 1728, y: 744 },
  surfaceReturn: { x: 1728, y: 785 },
};

export function canMoveInFacility(x, y) {
  const { width, length, obstacle } = FACILITY;
  if (x < RADIUS || y < RADIUS || x > width - RADIUS || y > length - RADIUS) return false;
  const cx = Math.max(obstacle.x, Math.min(x, obstacle.x + obstacle.w));
  const cy = Math.max(obstacle.y, Math.min(y, obstacle.y + obstacle.h));
  return (x - cx) ** 2 + (y - cy) ** 2 >= RADIUS ** 2;
}
