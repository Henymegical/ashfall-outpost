// Civil research mission assembly: abstract gameplay stages and inventory batches.
// These are inventory batches and gameplay work units, NOT a spacecraft
// engineering design or real components/propulsion construction instructions.
export const VOLUME_MISSION_STAGES=Object.freeze([
 Object.freeze({id:'assembly-base',name:'Наземная сборочная рама',input:Object.freeze({structuralFrame:4,steel:4,mechanism:2}),work:9000}),
 Object.freeze({id:'protective-module',name:'Защитные секции',input:Object.freeze({structuralFrame:4,insulation:4,seal:2}),work:12000}),
 Object.freeze({id:'service-module',name:'Служебный модуль',input:Object.freeze({wire:4,contact:4,circuit:2,cell:2,mechanism:2}),work:14000}),
 Object.freeze({id:'science-module',name:'Научный отсек',input:Object.freeze({scienceKit:1,structuralFrame:2,seal:2,insulation:2}),work:10000}),
]);
export const VOLUME_MISSION_INPUTS=Object.freeze([...new Set(VOLUME_MISSION_STAGES.flatMap(s=>Object.keys(s.input)))]);
const int=(n,max)=>Math.max(0,Math.min(max,Number.isFinite(n)?Math.floor(n):0));
export const volumeMissionYardUnlocked=p=>!!p&&(p.testAccess===true||(p.frameDelivered??0)>=4&&(p.insulationDelivered??0)>=2&&(p.sealDelivered??0)>=2&&(p.scienceKitDelivered??0)>=1&&(p.autoIronDelivered??0)>=30&&(p.coolingVerified??0)>=1);
// Fictional game milestones only. Durations drive a UI/visual event, not
// real spacecraft engineering, propulsion or navigation.
export const VOLUME_MISSION_QUALIFICATION_MS=15000,VOLUME_MISSION_COUNTDOWN_MS=2000,VOLUME_MISSION_DEPARTURE_MS=9000;
export function volumeMissionYardState(raw={}){
 const stage=int(raw.stage,VOLUME_MISSION_STAGES.length),recipe=VOLUME_MISSION_STAGES[stage];let mode=recipe?(raw.mode==='working'?'working':'idle'):['assembled','qualifying','qualified','departing','departed'].includes(raw.mode)?raw.mode:raw.certified===true?'qualified':'assembled';
 const elapsed=mode==='working'?int(raw.elapsed,recipe.work):mode==='qualifying'?int(raw.elapsed,VOLUME_MISSION_QUALIFICATION_MS):mode==='departing'?int(raw.elapsed,VOLUME_MISSION_DEPARTURE_MS):0;
 return {stage,mode,elapsed,certified:['qualified','departing','departed'].includes(mode)};
}
export function volumeMissionReadiness(base,unit){
 if(!volumeMissionYardUnlocked(base?.research?.volume??base?.programme))return {ok:false,reason:'research-incomplete'};
 if(!unit?.powered||unit.enabled===false||base?.powerOverride)return {ok:false,reason:'no-power'};
 if((base?.coreHealth??0)<100||(unit.hp??0)<80)return {ok:false,reason:'repair-required'};
 if(base?.phase==='wave'||base?.phase==='lost')return {ok:false,reason:'raid-active'};
 if(!base?.units?.some(u=>u.kind==='cooler'&&u.hp>0&&u.powered&&u.water>=4&&['cooling','standby'].includes(u.process)))return {ok:false,reason:'cooling-unavailable'};
 return {ok:true,reason:null};
}
export function volumeMissionStageStatus(yard,store,powered){const recipe=VOLUME_MISSION_STAGES[yard.stage],missing=recipe?Object.entries(recipe.input).filter(([k,n])=>(store[k]??0)<n).map(([key,n])=>({key,missing:n-(store[key]??0)})):[];return {recipe,missing,powered:!!powered,ready:!!recipe&&missing.length===0&&!!powered,assembled:yard.stage>=VOLUME_MISSION_STAGES.length};}
export function startVolumeMissionStage(yard,store,powered){const status=volumeMissionStageStatus(yard,store,powered);if(!status.recipe)return {error:'assembly-complete'};if(yard.mode==='working')return {error:'already-working'};if(!powered)return {error:'no-power'};if(status.missing.length)return {error:'materials'};yard.mode='working';yard.elapsed=0;return {error:null};}
export function cancelVolumeMissionStage(yard){if(yard.mode!=='working')return false;yard.mode='idle';yard.elapsed=0;return true;}
export function advanceVolumeMissionStage(yard,store,dt,powered){if(yard.mode!=='working')return null;const status=volumeMissionStageStatus(yard,store,powered);if(!status.recipe)return null;if(status.missing.length){cancelVolumeMissionStage(yard);return {cancelled:true};}if(!powered)return null;yard.elapsed=Math.min(status.recipe.work,yard.elapsed+Math.min(250,Math.max(0,Number(dt)||0)));if(yard.elapsed<status.recipe.work)return null;for(const [k,n] of Object.entries(status.recipe.input))store[k]-=n;yard.stage++;yard.elapsed=0;yard.mode=yard.stage===VOLUME_MISSION_STAGES.length?'assembled':'idle';return {completed:status.recipe.id,stage:yard.stage};}

// Unit fields use the established wire-safe elapsed/process and one integer.
export const missionStateOf=unit=>volumeMissionYardState({stage:unit?.missionStage,mode:unit?.process,elapsed:unit?.elapsed,certified:unit?.process==='qualified'});
export function writeMissionState(unit,state){unit.missionStage=state.stage;unit.process=state.mode;unit.elapsed=state.elapsed;return unit;}
export function restoreMissionUnit(unit){if(unit?.kind==='missionyard')writeMissionState(unit,missionStateOf(unit));return unit;}
export function missionYardAction(unit,action,powered,readiness={ok:powered,reason:'no-power'}){
 const state=missionStateOf(unit);if(action==='start'){const result=startVolumeMissionStage(state,unit,powered);if(!result.error)writeMissionState(unit,state);return result;}
 if(action==='cancel'){
  if(state.mode==='qualifying'){state.mode='assembled';state.elapsed=0;}else if(state.mode==='departing'&&state.elapsed<VOLUME_MISSION_COUNTDOWN_MS){state.mode='qualified';state.elapsed=0;}else if(!cancelVolumeMissionStage(state))return {error:'unavailable'};writeMissionState(unit,state);return {error:null};
 }
 if(action==='qualify'||action==='depart'){
  if(state.mode!==(action==='qualify'?'assembled':'qualified'))return {error:'unavailable'};if(!readiness.ok)return {error:readiness.reason??'no-power'};
  state.mode=action==='qualify'?'qualifying':'departing';state.elapsed=0;writeMissionState(unit,state);return {error:null};
 }
 return {error:'unavailable'};
}
export function advanceMissionUnit(unit,dt,powered,readiness={ok:powered}){
 const state=missionStateOf(unit),step=Math.min(250,Math.max(0,Number(dt)||0));let result=null;
 if(state.mode==='qualifying'){
  state.elapsed=readiness.ok?Math.min(VOLUME_MISSION_QUALIFICATION_MS,state.elapsed+step):0;
  if(state.elapsed>=VOLUME_MISSION_QUALIFICATION_MS){state.mode='qualified';state.elapsed=0;result={qualified:true};}
 }else if(state.mode==='departing'){
  if(state.elapsed<VOLUME_MISSION_COUNTDOWN_MS&&!readiness.ok){state.mode='qualified';state.elapsed=0;result={cancelled:true};}
  else{state.elapsed=Math.min(VOLUME_MISSION_DEPARTURE_MS,state.elapsed+step);if(state.elapsed>=VOLUME_MISSION_DEPARTURE_MS){state.mode='departed';state.elapsed=0;result={departed:true};}}
 }else result=advanceVolumeMissionStage(state,unit,dt,powered);
 writeMissionState(unit,state);return result;
}
export function missionDepartureVisual(unit){const state=missionStateOf(unit),t=state.mode==='departing'?Math.max(0,Math.min(1,(state.elapsed-VOLUME_MISSION_COUNTDOWN_MS)/(VOLUME_MISSION_DEPARTURE_MS-VOLUME_MISSION_COUNTDOWN_MS))):0;return {visible:state.mode!=='departed',lift:Math.round(t*t*40)*8,smoothLift:t*t*320,active:state.mode==='departing'&&state.elapsed>=VOLUME_MISSION_COUNTDOWN_MS};}
