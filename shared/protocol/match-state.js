import {sampleSite} from '../simulation/expedition.js';
import {GENERATOR_VERSION} from '../simulation/geography.js';
import { PROTOCOL_VERSION } from './index.js';
import { naturalResources, propId } from '../simulation/world.js';

export function projectMatch(match) {
  return {
    version: PROTOCOL_VERSION,
    epoch: match.epoch,
    time: match.time,
    phase: match.phase,
    wave: match.wave,
    nextWaveAt: match.nextWaveAt,
    coreHealth: match.coreHealth,
    online: match.online,
    powerOverride: Boolean(match.powerOverride),
    hasCore: match.hasCore,
    cave: JSON.stringify({
      seed:match.terrain.seed,generator:GENERATOR_VERSION,sector:match.cave.sector, scanner:match.scanner, expedition:match.expedition, sampleSite:sampleSite(match.cave.layout), veins:match.cave.veins,
      vents:match.cave.vents, enemies:match.cave.enemies, spores:match.cave.spores, shots:match.cave.shots,
    }),
    players: Object.fromEntries([...match.players].map(([id, player]) => [id, {
      ...player,
      miningElapsed: player.mining?.elapsed ?? 0,
      miningKind: player.mining?.target.kind ?? '',
    }])),
    bags: Object.fromEntries([...match.players].map(([id, player]) => [id, { ...player.bag, stock: player.stock }])),
    units: Object.fromEntries([...match.unitsById].map(([id, unit]) => [id, {
      ...unit,
      inDir: unit.inDir ?? unit.dir,
      flashUntil: unit.flashUntil ?? 0,
      aimAngle: unit.aimAngle ?? 0,
    }])),
    enemies: Object.fromEntries(match.enemies.map(enemy => [enemy.id, enemy])),
    rounds: Object.fromEntries(match.visibleRounds.map(round => [round.id, {
      x: round.origin.x, y: round.origin.y, endX: round.end.x, endY: round.end.y,
      time: round.time, duration: round.duration, source: round.source, ownerId:round.ownerId??'',commandId:round.commandId??0,
    }])),
    natural: Object.fromEntries([...match.natureById].filter(([, prop]) => prop.hp !== naturalResources[prop.kind].hp)
      .map(([id, prop]) => [id, { hp: prop.hp, flashUntil: prop.flashUntil ?? 0 }])),
    reserves: Object.fromEntries(match.oreCells.map(cell => [propId(cell), cell.reserve])),
  };
}
