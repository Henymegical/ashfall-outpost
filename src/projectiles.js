import { PixelBrush } from './pixel-brush.js';

export function drawRounds(graphics, rounds, time) {
  const brush = new PixelBrush(graphics);
  for (let i = rounds.length - 1; i >= 0; i--) {
    const { origin, end, time: start, duration, source } = rounds[i];
    const t = Math.max(0, Math.min(1, (time - start) / duration));
    brush.fillStyle(source === 'player' ? 0xffda87 : 0x9feae2)
      .fillRect(origin.x + (end.x - origin.x) * t - 1.6, origin.y + (end.y - origin.y) * t - 1.6, 3.2, 3.2);
  }
}
