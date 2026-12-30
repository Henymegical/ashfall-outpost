import {INK,outline,stroke,hull} from './surface-creature-brush.js';
// A basalt-dwelling lithovore resembles a squat broken stone while at rest.
// Opening plates reveal its warm organ, then a short directional tongue snaps
// out at the same locked heading as the simulated cone. No ground glow.
export function drawSurfaceMimic(g,p,time,moving,charge,attack,hit){
  g.fillStyle(0x171820,.48).fillEllipse(1,2,34,13);
  const gait=time*.018,bob=moving?Math.sin(gait)*.7:0,opening=charge*5+attack*3;
  for(const s of [-1,1])for(const u of [-8,5]){
    const step=moving?Math.cos(gait+u+s*2.4)*3:0;
    stroke(g,p(u,s*3,5+bob),p(u+step,s*10,1),INK,4.8);
    stroke(g,p(u,s*4,4+bob),p(u+step,s*10,1),0x726674,1.6);
  }
  hull(g,p,-7,0,9+bob,18,19,hit?0xd4927f:0x575361,0x948092,0x403a4b);
  const center=p(4,0,9+bob);
  g.fillStyle(INK).fillEllipse(center.x,center.y,17,12);
  g.fillStyle(charge?0xe9a465:0x8d665a).fillEllipse(center.x,center.y,12,8);
  for(const s of [-1,1]){
    const inner=p(2,s*(1+opening),12+bob),a=p(-4,s*6,13+bob),b=p(5,s*(9+opening),10+bob),c=p(12,s*(5+opening),7+bob);
    outline(g,[inner,a,b,c],hit?0xe3aa96:0x7f6a78);
    g.fillStyle(0xa08c92).fillPoints([inner,a,b],true);
    stroke(g,a,b,0xc0a89f,1.6);stroke(g,b,c,0x4c414e,1.6);
  }
  const eye=p(9,0,10+bob);g.fillStyle(charge?0xffd692:0xc2a48b).fillRect(eye.x-1.6,eye.y-1.6,3.2,2.4);
  if(charge>0||attack>0){
    const reach=attack>0?10+54*attack:5+charge*6;
    const a=p(10,0,7+bob),b=p(10+reach*.56,0,7+2*charge),c=p(10+reach,0,3);
    stroke(g,a,b,INK,5);stroke(g,b,c,INK,4);stroke(g,a,b,0xa55d67,3.2);stroke(g,b,c,0xe29b7a,1.6);
    g.fillStyle(0xffcc92).fillRect(c.x-1.6,c.y-1.6,3.2,2.4);
  }
}

export function mimicPose(enemy,clock){
  const attack=enemy.lastAttackAt>0?Math.max(0,Math.min(1,1-(clock-enemy.lastAttackAt)/260)):0;
  const locked=enemy.windupUntil>clock||attack>0;
  return {x:locked?(enemy.aimX??enemy.dx??-1):(enemy.dx??-1),y:locked?(enemy.aimY??enemy.dy??0):(enemy.dy??0),attack};
}
