// World coordinates use a square grid, independent of the camera.
export const WIDTH = 2240;
export const HEIGHT = 1920;
export const CELL = 32;
export const SPAWN = { x: 1120, y: 1010 };
export const PLAYER_SCALE = .75;
export const RADIUS = 10;

export const structures = [
  { x: 1664, y: 512, w: 256, h: 192, kind: 'ruin' },
];

export const CORE_HEALTH = 150;
export const createBag = () => ({ ore: 4, metal: 0, stone: 0, fiber: 0, crystal: 0 });
export const deposit = { x: 1216, y: 1088, w: CELL * 4, h: CELL * 4, kind: 'deposit' };
export const naturalResources = { tree: { hp:2, height:54, resource:'fiber' }, rock:{hp:3,height:24,resource:'stone'}, crystal:{hp:3,height:35,resource:'crystal'} };

export function createOreCells(field=deposit) {
  const cells=[];
  for(let x=field.x;x<field.x+field.w;x+=CELL) for(let y=field.y;y<field.y+field.h;y+=CELL)
    cells.push({x,y,w:CELL,h:CELL,kind:'deposit',reserve:48});
  return cells;
}
export function oreAt(cells,x,y) {
  return cells.find(p=>p.reserve>0 && x>=p.x && y>=p.y && x<p.x+p.w && y<p.y+p.h);
}

export function randomSource(seed) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function createProps() {
  const random = randomSource(8237);
  const props = [...structures.map(structure => ({ ...structure })), ...createOreCells()];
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
    props.push({ x, y, w, h, kind, hp:naturalResources[kind].hp });
  }
  return props;
}

export function canStand(x, y, props, radius=RADIUS) {
  if (x < radius || y < radius || x > WIDTH - radius || y > HEIGHT - radius) {
    return false;
  }
  return !props.some(prop => {
    if (prop.kind === 'deposit' || prop.kind === 'belt') return false;
    const closestX = Math.max(prop.x, Math.min(x, prop.x + prop.w));
    const closestY = Math.max(prop.y, Math.min(y, prop.y + prop.h));
    return (x - closestX) ** 2 + (y - closestY) ** 2 < radius ** 2;
  });
}

export const MOVE_SPEED = 245;

export function moveActor(position, direction, dt, canMove) {
  const x = position.x + direction.x * MOVE_SPEED * dt / 1000;
  if (canMove(x, position.y)) position.x = x;
  const y = position.y + direction.y * MOVE_SPEED * dt / 1000;
  if (canMove(position.x, y)) position.y = y;
}

export function distanceToProp(position, prop) {
  const x = Math.max(prop.x, Math.min(position.x, prop.x + prop.w));
  const y = Math.max(prop.y, Math.min(position.y, prop.y + prop.h));
  return Math.hypot(x - position.x, y - position.y);
}

export const propId = prop => `${prop.kind}:${prop.x},${prop.y}`;
