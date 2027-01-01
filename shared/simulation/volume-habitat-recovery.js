import {vlength,vsub} from './planet-volume.js';
// A cleared habitat slowly becomes suitable for another generation only
// while undisturbed and a compatible live neighbour can supply offspring. No timed creature appears on top of the player; the
// existing canonical habitat wake procedure remains the only birth path.
export const HABITAT_RECOVERY_MS=20*60*1000,HABITAT_RECOVERY_LIMIT=256;
export const canonicalHabitatId=id=>String(id).replace(/:g[1-9][0-9]*$/,'');
export const habitatGenerationId=(id,generation=0)=>generation>0?canonicalHabitatId(id)+':g'+generation:canonicalHabitatId(id);
const ordinary=(id,kind)=>typeof id==='string'&&(id.startsWith('surface:')||id.startsWith('cave:'))&&!['warden','crusher','prism'].includes(kind);
const valid=x=>Array.isArray(x)&&x.length===3&&x.every(Number.isFinite);
const distance=(a,b)=>vlength(vsub(a,b));
export function restoreHabitatRecovery(raw,killed){
 const map=new Map();
 for(const r of Array.isArray(raw)?raw:[]){
  if(map.size>=HABITAT_RECOVERY_LIMIT)break;
  if(!ordinary(r?.id,r.kind)||!killed.has(r.id)||!valid(r.home)||!Number.isFinite(r.remaining)||r.remaining<=0)continue;
  map.set(r.id,{id:r.id,kind:r.kind,cave:r.cave===true,home:[...r.home],remaining:Math.min(HABITAT_RECOVERY_MS*2,r.remaining)});
 }
 return map;
}
export function scheduleHabitatRecovery(recovery,enemy){
 if(!enemy||enemy.raid||enemy.formerRaid||!ordinary(enemy.id,enemy.kind)||!valid(enemy.home)||recovery.has(enemy.id)||recovery.size>=HABITAT_RECOVERY_LIMIT)return false;
 recovery.set(enemy.id,{id:enemy.id,kind:enemy.kind,cave:enemy.cave===true,home:[...enemy.home],remaining:enemy.cave?HABITAT_RECOVERY_MS*2:HABITAT_RECOVERY_MS});return true;
}
export function advanceHabitatRecovery(recovery,killed,ms,players,sites,head=null,sourceAvailable=()=>false){
 if(!Number.isFinite(ms)||ms<=0)return [];
 const ready=[];for(const [id,r] of recovery){
  const occupied=players.some(p=>distance(p,r.home)<(r.cave?240:620));
  const disturbed=r.cave?Boolean(head&&distance(head.position,r.home)<260):sites.some(s=>distance(s.position,r.home)<330);
  if(occupied||disturbed||!sourceAvailable(r))continue;
  r.remaining=Math.max(0,r.remaining-ms);if(!r.remaining){recovery.delete(id);ready.push({id,habitat:canonicalHabitatId(id)});}
 }
 return ready;
}
