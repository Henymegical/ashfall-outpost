export const carbine = { cooldown: 380, range: 400 };

export function launchRound(origin, end, time, source, enemy) {
  const duration = Math.max(26, Math.hypot(end.x - origin.x, end.y - origin.y) / 1.65);
  return { origin, end, time, duration, source, enemy };
}

export function drawRounds(graphics, rounds, time, resolveHit) {
  for (let i = rounds.length - 1; i >= 0; i--) {
    const { origin, end, time: start, duration, source, enemy } = rounds[i];
    const t = (time - start) / duration;
    if (t >= 1) {
      if (enemy) resolveHit(enemy, time);
      rounds.splice(i, 1);
      continue;
    }
    graphics.fillStyle(source === 'player' ? 0xffda87 : 0x9feae2)
      .fillCircle(origin.x + (end.x - origin.x) * t, origin.y + (end.y - origin.y) * t, 3);
  }
}
