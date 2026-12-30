// Cosmetic only. The simulation still controls whether the drill is working.
export const DRILL_CYCLE_MS=2400,DRILL_LIFT=19;
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
export function drillCycle(elapsed){
 const t=((elapsed%DRILL_CYCLE_MS)+DRILL_CYCLE_MS)%DRILL_CYCLE_MS;
 if(t<470)return {lift:DRILL_LIFT*(1-smooth(t/470)),speed:.22+.78*smooth(t/470),stage:'lower'};
 if(t<1520)return {lift:0,speed:1,stage:'drill'};
 if(t<1960){const u=smooth((t-1520)/440);return {lift:DRILL_LIFT*u,speed:1-u,stage:'raise'};}
 return {lift:DRILL_LIFT,speed:0,stage:'rest'};
}
export function advanceDrillMotion(state,time,active){
 if(!Number.isFinite(time))time=0;
 const old=state??{time,elapsed:0,lift:DRILL_LIFT,spin:0};
 const dt=clamp(time-old.time,0,100),elapsed=active?(old.elapsed+dt)%DRILL_CYCLE_MS:0;
 const next=active?drillCycle(elapsed):{lift:DRILL_LIFT,speed:0,stage:'rest'};
 const lift=old.lift+clamp(next.lift-old.lift,-dt*.092,dt*.092);
 const spin=(old.spin+dt*next.speed/75)%3;
 return {time,elapsed,lift,spin,stage:next.stage,contact:active&&next.stage==='drill'&&lift<.6};
}

// A tiny cosmetic vibration of frame and moving mechanism, not physics.
export function drillShake(motion,time){
 if(!motion?.contact)return {x:0,y:0};
 return {x:.45*Math.sin(time*.039)+.10*Math.sin(time*.091),y:.23*Math.sin(time*.053)};
}
