import {volumeGridToRadial,volumeDistanceToFootprint} from './volume-grid.js';
import {somePropNear} from './prop-index.js';
import {emptyMaterials} from './materials.js';
import {populate,randomSource} from './geography.js';
export {randomSource};
import {activeTerrain,RELIEF_DEPOSITS,worldWidth as WIDTH,worldHeight as HEIGHT} from './terrain.js';
// World coordinates use a square grid, independent of the camera.
export {WIDTH,HEIGHT};
export const CELL = 32;
export const SPAWN = { x: 1120, y: 1010 };
export const PLAYER_SCALE = .75;
export const RADIUS = 10;

export const structures = [
  { x: 1664, y: 512, w: 256, h: 192, kind: 'ruin' },
];

export const CORE_HEALTH = 150;
export const createBag = () => ({...emptyMaterials(),ore:4});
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

export function createProps() {
  if(activeTerrain.seed!==null)return populate(activeTerrain,[...createOreCells(),...activeTerrain.deposits.flatMap(d=>createOreCells(d))],naturalResources);
  const random = randomSource(8237);
  const props=[...structures.map(structure=>({...structure})),...createOreCells(),...RELIEF_DEPOSITS.flatMap(field=>createOreCells(field))];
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
  return !somePropNear(props,x-radius,y-radius,x+radius,y+radius,prop => {
    if (prop.kind === 'deposit' || prop.kind === 'belt') return false;
    // Cheap exact broad phase: the enlarged surface has many far-away props.
    // A circle whose enclosing square cannot reach the rectangle can never
    // collide, including exact tangency under the strict narrow-phase rule.
    if(prop.x-x>=radius||x-(prop.x+prop.w)>=radius||prop.y-y>=radius||y-(prop.y+prop.h)>=radius)return false;
    const closestX = Math.max(prop.x, Math.min(x, prop.x + prop.w));
    const closestY = Math.max(prop.y, Math.min(y, prop.y + prop.h));
    const dx=x-closestX,dy=y-closestY;return dx*dx+dy*dy<radius*radius;
  });
}

export const MOVE_SPEED = 245;

// Advance right up to a collision rather than rejecting the entire axis
// movement. This makes a render preview of part of a step agree with the
// complete authoritative step at the same wall, and keeps sliding continuous.
function sweepAxis(position,axis,amount,canMove){
  if(Math.abs(amount)<1e-6)return;
  const start=position[axis];
  const allowed=v=>axis==='x'?canMove(v,position.y):canMove(position.x,v);
  if(allowed(start+amount)){position[axis]=start+amount;return;}
  if(!allowed(start)||!allowed(start+Math.sign(amount)*1e-4))return;
  let lo=0,hi=1;
  for(let n=0;n<16;n++){
    const mid=(lo+hi)*.5;
    if(allowed(start+amount*mid))lo=mid;else hi=mid;
  }
  const advance=amount*lo;
  if(Math.abs(advance)>1e-4)position[axis]=start+advance;
}

export function moveActor(position, direction, dt, canMove) {
  const dx=direction.x*MOVE_SPEED*dt/1000,dy=direction.y*MOVE_SPEED*dt/1000;
  // Bound each swept segment, including diagonal motion or long frames, so
  // a narrow obstacle cannot be skipped by an oversized movement.
  const steps=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))/6));
  for(let i=0;i<steps;i++){
    sweepAxis(position,'x',dx/steps,canMove);
    sweepAxis(position,'y',dy/steps,canMove);
  }
}

export function distanceToProp(position, prop) {
  if(prop.volumeGrid){const physical=position.volumeActor?.position??volumeGridToRadial(position.x,position.y);return physical?volumeDistanceToFootprint(physical,prop):Infinity;}
  const x = Math.max(prop.x, Math.min(position.x, prop.x + prop.w));
  const y = Math.max(prop.y, Math.min(position.y, prop.y + prop.h));
  return Math.hypot(x - position.x, y - position.y);
}

export const propId = prop => `${prop.kind}:${prop.x},${prop.y}`;
