import {project} from './projection.js';

// Advance the gait only on actual displayed travel, preserving phase on stops.
export function caveCreaturePose(view,sample,time,clock){
  const previous=view.caveMotion;
  const dt=previous?Math.max(1,Math.min(100,time-previous.time)):16;
  const distance=previous?Math.hypot(sample.x-previous.x,sample.y-previous.y):0;
  const traveled=distance<80?distance:0;
  const speed=traveled*1000/dt;
  const target=Math.min(1,speed/42);
  const gait=previous?previous.gait+(target-previous.gait)*(1-Math.exp(-dt/65)):0;
  const charging=Boolean(sample.charge&&clock>=sample.charge&&clock<sample.charge+280);
  const preparation=sample.charge&&clock<sample.charge?Math.max(0,Math.min(1,1-(sample.charge-clock)/520)):0;
  // A dash is a long, low bound rather than a 10 Hz walk cycle.
  // Increase stride length with speed and cap cadence at 3.5 cycles/s.
  const strideLength=Math.max(charging?80:36,speed/3.5);
  const phase=(previous?.phase??sample.id*1.3)+traveled*Math.PI*2/strideLength;
  const dash=(previous?.dash??0)+((charging?1:0)-(previous?.dash??0))*(1-Math.exp(-dt/42));
  const brace=(previous?.brace??0)+(preparation-(previous?.brace??0))*(1-Math.exp(-dt/48));
  const heading=project(sample.headingX??1,sample.headingY??0);
  const attackTarget=sample.windup?Math.max(0,Math.min(1,1-(sample.windup-clock)/850)):
    sample.charge?Math.max(0,Math.min(1,1-(sample.charge-clock)/520)):0;
  const attack=(previous?.attack??0)+(attackTarget-(previous?.attack??0))*(1-Math.exp(-dt/65));
  // Damage feedback decays instead of switching the carapace palette for 180 ms.
  const impact=creatureImpact(sample.flash,clock,180);
  view.caveMotion={x:sample.x,y:sample.y,time,gait,phase,dash,brace,attack};
  return {time,direction:heading,moving:traveled>.001||gait>.03,gait,walkPhase:phase,attack,dash,brace,impact};
}

export function creatureImpact(deadline,clock,duration=160){
  return Math.max(0,Math.min(1,((deadline??0)-clock)/duration));
}

// One hit envelope for all parts of every creature, preserving dark edges.
export function creatureHitTint(color,impact,strength=.65){
  const t=Math.max(0,Math.min(1,impact))*strength,target=0xf5d2b8;
  const channel=shift=>Math.round(((color>>shift)&255)*(1-t)+((target>>shift)&255)*t);
  return (channel(16)<<16)|(channel(8)<<8)|channel(0);
}
