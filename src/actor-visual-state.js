const finite=(x,fallback=0)=>Number.isFinite(x)?x:fallback;
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,finite(x)));
export function safeDirection(value,fallback={x:1,y:0}){
  const v=value?.facing??value;
  const length=Math.hypot(v?.x,v?.y);
  if(Number.isFinite(length)&&length>1e-6)return {x:v.x/length,y:v.y/length};
  const d=Math.hypot(fallback?.x,fallback?.y);
  return Number.isFinite(d)&&d>1e-6?{x:fallback.x/d,y:fallback.y/d}:{x:1,y:0};
}
export function explorerVisualState(view,facing,options={}){
  const direction=safeDirection(facing,view.lastFacing);
  view.lastFacing=direction;
  return {direction,options:{...options,time:finite(options.time),moving:Boolean(options.moving),
    moveFacing:safeDirection(options.moveFacing,direction),mining:clamp(options.mining,0,1),
    recoil:clamp(options.recoil,0,1),slope:clamp(options.slope,-1,1)}};
}
