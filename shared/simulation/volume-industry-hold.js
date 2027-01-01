import {INTERACT_RANGE} from './actions.js';
import {volumeDistanceToFootprint} from './volume-grid.js';
import {volumePowerInRange,VOLUME_POWER_RADIUS} from './volume-power.js';

// A local, reversible production hold. It never switches off safety,
// logistics, power generation, lights, cooling, or the expedition yard.
// The existing underground cutter is intentionally an independent control.
const HOLD_KINDS=new Set(['drill','furnace','assembler']);
export const isVolumeIndustryHeld=p=>p?.volumeGrid===true&&HOLD_KINDS.has(p.kind)&&p.enabled===false&&p.industryHeld===true&&p.hp>0;
export function volumeIndustryHoldPlan(units,position,radius){
 const core=units.find(p=>p.kind==='relay'&&p.volumeGrid&&p.hp>0&&p.enabled!==false);
 const accessible=Boolean(core&&position&&volumeDistanceToFootprint(position,core,radius)<=INTERACT_RANGE);
 const local=core?units.filter(p=>p.volumeGrid&&p.hp>0&&HOLD_KINDS.has(p.kind)&&volumePowerInRange(core,p)):[];
 return {core,accessible,running:local.filter(p=>p.enabled!==false),held:local.filter(isVolumeIndustryHeld),radius:VOLUME_POWER_RADIUS};
}
export function applyVolumeIndustryHold(match,player,hold){
 if(typeof hold!=='boolean'||player?.zone!=='surface'||!player.volumeActor)return {error:'wrong-zone'};
 const plan=volumeIndustryHoldPlan(match.units,player.volumeActor.position,match.volumeWorld.radius);
 if(!plan.core||!match.coreHealth)return {error:'no-target'};
 if(!plan.accessible)return {error:'out-of-range'};
 const targets=hold?plan.running:plan.held;
 for(const p of targets){p.enabled=!hold;p.industryHeld=hold;}
 return {error:null,moved:targets.length};
}
