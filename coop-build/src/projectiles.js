import { PixelBrush } from './pixel-brush.js';

export function drawRounds(graphics, rounds, time) {
  const brush = new PixelBrush(graphics);
  for (let i = rounds.length - 1; i >= 0; i--) {
    const { origin, end, time: start, duration, source } = rounds[i];
    const t=(time-start)/duration;
    if(t<0||t>=1)continue;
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
