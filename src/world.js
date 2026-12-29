// World coordinates use a square grid, independent of the camera.
export const WIDTH = 2240;
export const HEIGHT = 1920;
export const CELL = 64;
export const SPAWN = { x: 1120, y: 1010 };
export const RADIUS = 13;

export const structures = [
  { x: 1088, y: 832, w: 128, h: 128, kind: 'relay' },
  { x: 896, y: 1024, w: 128, h: 64, kind: 'machine' },
  { x: 1344, y: 960, w: 64, h: 128, kind: 'machine' },
  { x: 1664, y: 512, w: 256, h: 192, kind: 'ruin' },
];

export const gameState = { ore: 0, turrets: [], drills: [], coreHealth: 150 };
export const deposit = { x: 1216, y: 1088, w: CELL * 2, h: CELL * 2, kind: 'deposit' };

export function randomSource(seed) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function createProps() {
  const random = randomSource(8237);
  const props = [...structures.map(structure => ({ ...structure })), { ...deposit }, ...gameState.turrets, ...gameState.drills];
  for (let i = 0; i < 250; i++) {
    const x = 56 + random() * (WIDTH - 112);
    const y = 56 + random() * (HEIGHT - 112);
    const kind = random() < 0.53 ? 'tree' : random() < 0.65 ? 'rock' : 'crystal';
    const w = 22 + Math.floor(random() * 32);
    const h = Math.round(w * 0.75);
    if (x > 740 && x < 1520 && y > 685 && y < 1230) continue;
    if (Math.abs(y - (980 - (x - 1300) * 0.46)) < 46 && x > 1300) continue;
    if (props.some(p => x < p.x + p.w + 20 && x + w + 20 > p.x &&
                        y < p.y + p.h + 20 && y + h + 20 > p.y)) continue;
    props.push({ x, y, w, h, kind });
  }
  return props;
}

export function canStand(x, y, props) {
  if (x < RADIUS || y < RADIUS || x > WIDTH - RADIUS || y > HEIGHT - RADIUS) {
    return false;
  }
  return !props.some(prop => {
    if (prop.kind === 'deposit') return false;
    const closestX = Math.max(prop.x, Math.min(x, prop.x + prop.w));
    const closestY = Math.max(prop.y, Math.min(y, prop.y + prop.h));
    return (x - closestX) ** 2 + (y - closestY) ** 2 < RADIUS ** 2;
  });
}
