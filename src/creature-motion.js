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
  const phase=(previous?.phase??sample.id*1.3)+traveled*Math.PI*2/36;
  const heading=project(sample.headingX??1,sample.headingY??0);
  const attack=sample.windup?Math.max(0,Math.min(1,1-(sample.windup-clock)/850)):
    sample.charge?Math.max(0,Math.min(1,1-(sample.charge-clock)/520)):0;
  view.caveMotion={x:sample.x,y:sample.y,time,gait,phase};
  return {time,direction:heading,moving:traveled>.001||gait>.03,gait,walkPhase:phase,attack};
}
