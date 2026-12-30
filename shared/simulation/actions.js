import {surfaceOreKey} from './surface-geology.js';
import {somePropNear,filterPropsNear} from './prop-index.js';
import { drillOre } from './factory.js';
import {FREIGHT_MOUTH_RANGE,freightBlocksEntrance} from './freight.js';
import { isLevelFootprint,CAVE_MOUTH } from './terrain.js';
import { canStand, distanceToProp, HEIGHT, naturalResources, WIDTH, CORE_HEALTH } from './world.js';

export const BUILD_RANGE = 280;
export const MINE_RANGE = 48;
export const INTERACT_RANGE = 112;
export const MINE_DURATION = 1100;

export function placementError(cell, unit, position, props, oreCells) {
  if (!cell) return 'outside-grid';
  const { x, y } = cell;
  const { w, h, kind } = unit;
  if (x + w > WIDTH || y + h > HEIGHT) return 'outside-map';
  if(kind==='caveprobe')return 'cave-only';
  if(kind==='freight'){
    if(props.some(p=>p.kind==='freight'))return 'freight-exists';
    if(distanceToProp({x:x+w/2,y:y+h/2},CAVE_MOUTH)>FREIGHT_MOUTH_RANGE)return 'freight-mouth';
    if(freightBlocksEntrance(x,y,w,h,CAVE_MOUTH))return 'freight-clear';
  }
  if(!isLevelFootprint(x,y,w,h,kind==='freight'?8:.25))return 'uneven-ground';
  if (Math.hypot(x + w / 2 - position.x, y + h / 2 - position.y) > BUILD_RANGE) return 'too-far';
  if (kind === 'drill' && !drillOre({ x, y, w, h }, oreCells)) return 'no-ore';
  if (somePropNear(props,x,y,x+w,y+h,p => p.kind !== 'deposit' && x < p.x + p.w && x + w > p.x && y < p.y + p.h && y + h > p.y)) return 'occupied';
  if (kind !== 'belt' && !canStand(position.x, position.y, [{ kind, x, y, w, h }])) return 'player-blocking';
  return '';
}

export function selectMiningTarget(position, props, oreCells, units, aimed, continuing) {
  const close = prop => distanceToProp(position, prop) <= MINE_RANGE;
  const distance = prop => Math.hypot(prop.x + prop.w / 2 - position.x, prop.y + prop.h / 2 - position.y);
  const available = oreCells.filter(p => p.reserve > 0 && close(p) &&
    !units.some(u => u.kind === 'drill' && p.x >= u.x && p.x < u.x + u.w && p.y >= u.y && p.y < u.y + u.h));
  if (continuing) {
    return props.includes(continuing) && close(continuing) &&
      (continuing.kind !== 'deposit' || available.includes(continuing)) ? continuing : null;
  }
  if(aimed?.kind==='deposit')return available.includes(aimed)?aimed:null;
  if (aimed && close(aimed)) return aimed;
  const nearest = candidates => candidates.sort((a, b) => distance(a) - distance(b))[0];
  return nearest(available) ?? nearest(filterPropsNear(props,position.x-MINE_RANGE,position.y-MINE_RANGE,position.x+MINE_RANGE,position.y+MINE_RANGE,p => naturalResources[p.kind] && close(p)));
}

export function mineOre(prop, bag) {
  if (prop.reserve <= 0) return false;
  prop.reserve--;
  const key=surfaceOreKey(prop);bag[key]=(bag[key]??0)+1;
  return true;
}

export function damageNaturalResource(prop, bag) {
  prop.hp--;
  if (prop.hp > 0) return false;
  bag[naturalResources[prop.kind].resource] += 2;
  return true;
}

export function repairNearest(position, units, bag, base = bag) {
  const distance = prop => Math.hypot(prop.x + prop.w / 2 - position.x, prop.y + prop.h / 2 - position.y);
  const target = units.filter(p => distance(p) < 120).sort((a, b) => distance(a) - distance(b))[0];
  if (!target) return 'no-target';
  const core = target.kind === 'relay';
  const health = core ? base.coreHealth : target.hp;
  const maximum = core ? CORE_HEALTH : target.maxHp;
  if (health >= maximum) return 'full';
  if (bag.ore < 2) return 'no-ore';
  bag.ore -= 2;
  const repaired = Math.min(maximum, health + 35);
  if (core) base.coreHealth = repaired;
  else target.hp = repaired;
  return 'repaired';
}

export function canUpgradeScanner(position,units){
  return units.some(p=>p.kind==='relay'&&distanceToProp(position,p)<64);
}
