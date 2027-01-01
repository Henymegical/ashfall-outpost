// Short-term industrial alarm only. Existing creatures and long-term
// habitat changes are not affected by pausing machinery.
export const VOLUME_ECOLOGY_CALM_TARGET=.25;
const FAST=.9,SLOW=.35;
export function volumeEcologyRecovery(clock,interval,dt){
 const value=Math.max(0,Number(clock)||0),threshold=Math.max(1,Number(interval)||1)*VOLUME_ECOLOGY_CALM_TARGET,ms=Math.max(0,Number(dt)||0);
 const high=Math.max(0,value-threshold),fastMs=Math.min(ms,high/FAST),after=Math.max(0,value-fastMs*FAST);
 return Math.max(0,after-(ms-fastMs)*SLOW);
}
export function volumeEcologyCalmSeconds(clock,interval){
 const threshold=Math.max(1,Number(interval)||1)*VOLUME_ECOLOGY_CALM_TARGET;
 return Math.ceil(Math.max(0,(Number(clock)||0)-threshold)/FAST/1000);
}
