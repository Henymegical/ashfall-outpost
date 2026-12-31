import {safeDirection} from './actor-visual-state.js';

// Call only from pointerdown. The last changed button, not held state, is
// the intention: pressing RMB while LMB is held must not fire again.
export const isPrimaryPress=pointer=>Boolean(pointer?.wasTouch)||(pointer?.button??pointer?.event?.button)===0;
export const isSecondaryPress=pointer=>(pointer?.button??pointer?.event?.button)===2;

export function shotPose(facing,shotFacing,now,lastShot,cooldown,mining=false){
  const age=now-lastShot;
  const aiming=!mining&&Number.isFinite(age)&&age>=0&&age<cooldown;
  return {aiming,facing:aiming?safeDirection(shotFacing,facing):safeDirection(facing),
    recoil:aiming?Math.max(0,1-age/125):0};
}
