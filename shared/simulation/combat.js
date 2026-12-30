import {filterPropsNear} from './prop-index.js';
import {dampenerFactor} from './base-energy.js';
import {worldShot} from './shot.js';
import { project } from './projection.js';
import {projectSurface,terrainLineClear} from './terrain.js';
import { canStand, naturalResources, PLAYER_SCALE, SPAWN } from './world.js';

export const carbine = { cooldown: 380, range: 400 };
export const FIRST_WAVE_DELAY = 120000;
export const NEXT_WAVE_DELAY = 30000;
export const WAVE_COUNT = 3;
export const ATTACK_COOLDOWN = 1200;

const spawnPositions = [
  { x: 1430, y: 1210 }, { x: 1500, y: 1100 }, { x: 1500, y: 1300 }, { x: 1390, y: 1310 },
];

export function createWave(number) {
  return spawnPositions.slice(0, number + 1).map(position => ({
    ...position, health: 3, attackAt: 0, flashUntil: 0,
  }));
}

export function launchRound(origin, end, time, source, enemy) {
  const duration = Math.max(26, Math.hypot(end.x - origin.x, end.y - origin.y) / 1.65);
  return { origin, end, time, duration, source, enemy };
}

export function advanceRounds(rounds, time, resolveHit) {
  for (let i = rounds.length - 1; i >= 0; i--) {
    const round = rounds[i];
    if (time - round.time < round.duration) continue;
    if (round.enemy) resolveHit(round.enemy, time, round);
    rounds.splice(i, 1);
  }
}

function hitCircle(target) {
  const natural = naturalResources[target.kind];
  if (!natural) {
    const point = projectSurface(target.x, target.y);
    return { x: point.x, y: point.y - 9, radius: 13 };
  }
  const point = projectSurface(target.x + target.w / 2, target.y + target.h / 2);
  const halfWidth=Math.abs(project(target.w/2,0).x)+Math.abs(project(0,target.h/2).x);
  return { x: point.x, y: point.y - natural.height * 0.35, radius: Math.max(9, halfWidth * 0.65) };
}

export function fireCarbine(position, target, candidates, weapon, time) {
  if(target.world)return worldShot(position,target,candidates,weapon,time);
  const foot = projectSurface(position.x, position.y);
  const origin = { x: foot.x, y: foot.y - 23 * PLAYER_SCALE };
  const angle = Math.atan2(target.y - origin.y, target.x - origin.x);
  const facing = { x: Math.cos(angle), y: Math.sin(angle) };
  const vx = facing.x * weapon.range;
  const vy = facing.y * weapon.range;
  let hit = null;
  let nearest = 1;
  for (const candidate of candidates) {
    const center=naturalResources[candidate.kind]?{x:candidate.x+candidate.w/2,y:candidate.y+candidate.h/2}:candidate;
    if(!terrainLineClear(position,center,23*PLAYER_SCALE,naturalResources[candidate.kind]?.height*.35||9))continue;
    const p = hitCircle(candidate);
    const fraction = ((p.x - origin.x) * vx + (p.y - origin.y) * vy) / (vx * vx + vy * vy);
    const t = Math.max(0, Math.min(1, fraction));
    if ((hit === null || t < nearest) && Math.hypot(p.x - origin.x - vx * t, p.y - origin.y - vy * t) < p.radius) {
      nearest = t;
      hit = candidate;
    }
  }
  const end = { x: origin.x + vx * nearest, y: origin.y + vy * nearest };
  const muzzle = { x: origin.x + 22 * PLAYER_SCALE * facing.x, y: origin.y + 22 * PLAYER_SCALE * facing.y };
  return { facing, round: launchRound(muzzle, end, time, 'player', hit) };
}

export function damageCreature(enemy, time) {
  enemy.health -= 1;
  enemy.flashUntil = time + 160;
  return enemy.health <= 0;
}

export function stepEnemy(enemy, position, units, props, time, delta) {
  const building = units.reduce((closest, prop) => {
    if (prop.kind === 'belt') return closest;
    const x = prop.x + prop.w / 2;
    const y = prop.y + prop.h / 2;
    const distance = Math.hypot(enemy.x - x, enemy.y - y);
    return !closest || distance < closest.distance ? { prop, x, y, distance } : closest;
  }, null);
  if (!position && !building) return { dx: -1, dy: 0, moving: false, attack: null };
  const playerDistance = position ? Math.hypot(enemy.x - position.x, enemy.y - position.y) : Infinity;
  const targetsPlayer = position && (playerDistance < 125 || !building);
  const target = targetsPlayer ? position : building;
  const dx = target.x - enemy.x;
  const dy = target.y - enemy.y;
  const distance = Math.hypot(dx, dy);
  const attackDistance = targetsPlayer ? 25 : Math.max(building.prop.w, building.prop.h) / 2 + 14;
  let moving = false;
  let attack = null;
  if (distance > attackDistance) {
    const amount = Math.min(126 * dampenerFactor(enemy,units) * Math.min(delta, 50) / 1000, distance - attackDistance);
    const span=amount+8,loX=enemy.x-span,loY=enemy.y-span,hiX=enemy.x+span,hiY=enemy.y+span;
    const obstacles=filterPropsNear(props,loX,loY,hiX,hiY,p=>p!==building?.prop&&p.x+p.w>=loX&&p.x<=hiX&&p.y+p.h>=loY&&p.y<=hiY);
    for (const angle of [0, Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2]) {
      const vx = (dx * Math.cos(angle) - dy * Math.sin(angle)) / distance * amount;
      const vy = (dx * Math.sin(angle) + dy * Math.cos(angle)) / distance * amount;
      if (!canStand(enemy.x + vx, enemy.y + vy, obstacles, 8)) continue;
      enemy.x += vx;
      enemy.y += vy;
      moving = amount > 0;
      break;
    }
  } else if (time >= enemy.attackAt) {
    enemy.attackAt = time + ATTACK_COOLDOWN;
    attack = targetsPlayer ? { player: true } : { building: building.prop };
  }
  return { dx, dy, moving, attack };
}

export function damagePlayer(health,amount=10) {
  const remaining = Math.max(0, health - amount);
  return remaining ? { health: remaining } : { health: 100, respawn: { ...SPAWN } };
}

export function damageBuilding(building, base, time,amount=10) {
  if (building.kind === 'relay') {
    base.coreHealth = Math.max(0, base.coreHealth - amount);
    return base.coreHealth === 0 ? 'lost' : 'hit';
  }
  building.hp -= amount;
  building.flashUntil = time + 200;
  return building.hp <= 0 ? 'destroyed' : 'hit';
}

export function turretTarget(turret, enemies) {
  const x = turret.x + turret.w / 2;
  const y = turret.y + turret.h / 2;
  return enemies.find(enemy => Math.hypot(x - enemy.x, y - enemy.y) < 300&&terrainLineClear({x,y},enemy,18,9));
}

export function fireTurret(turret, enemy, time) {
  const center = projectSurface(turret.x + turret.w / 2, turret.y + turret.h / 2);
  const mount = { x: center.x, y: center.y - 18 };
  const end = projectSurface(enemy.x, enemy.y);
  end.y -= 9;
  const angle = Math.atan2(end.y - mount.y, end.x - mount.x);
  if (time < (turret.nextShot || 0)) return { angle };
  turret.nextShot = time + 850;
  const origin = { x: mount.x + 27 * Math.cos(angle), y: mount.y + 27 * Math.sin(angle) };
  return { angle, round: launchRound(origin, end, time, 'turret', enemy) };
}
