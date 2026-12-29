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
    hasCore: match.hasCore,
    cave: JSON.stringify({
      sector:match.cave.sector, scanner:match.scanner, veins:match.cave.veins, beacons:match.cave.beacons,
      vents:match.cave.vents, enemies:match.cave.enemies, spores:match.cave.spores, shots:match.cave.shots,
      signals:match.cave.signals,
      samples:Object.fromEntries([...match.players].map(([id,player])=>[id,player.caveSamples??[]])),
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
