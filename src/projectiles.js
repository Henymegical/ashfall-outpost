import {PixelBrush} from './pixel-brush.js';
export const carbine = { cooldown: 380, range: 400 };

export function launchRound(origin, end, time, source, enemy) {
  const duration = Math.max(26, Math.hypot(end.x - origin.x, end.y - origin.y) / 1.65);
  return { origin, end, time, duration, source, enemy };
}

export function drawRounds(graphics, rounds, time, resolveHit) {
  const brush=new PixelBrush(graphics);
  for (let i = rounds.length - 1; i >= 0; i--) {
    const { origin, end, time: start, duration, source, enemy } = rounds[i];
    const t = Math.max(0,(time - start) / duration);
    if (t >= 1) {
      if (enemy) resolveHit(enemy, time, rounds[i]);
      rounds.splice(i, 1);
      continue;
    }
    if(rounds[i].hiddenDuringCave)continue;
    const dx=end.x-origin.x,dy=end.y-origin.y;
    const x=origin.x+dx*t,y=origin.y+dy*t;
    const tail=Math.max(0,t-.11);
    const color=source==='player'?0xffbe71:0x83dfd5;
    brush.lineStyle(3.2,color,.32).lineBetween(origin.x+dx*tail,origin.y+dy*tail,x,y);
    brush.lineStyle(1.6,color,.85).lineBetween(origin.x+dx*tail,origin.y+dy*tail,x,y);
    brush.fillStyle(color,.20).fillEllipse(x,y,8,6);
    brush.fillStyle(0xfff2d5).fillRect(x-1.6,y-1.6,3.2,3.2);
  }
}
