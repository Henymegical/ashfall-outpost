import {vlength,vsub,volumeDepth} from './planet-volume.js';
// A short-lived vibration field is spatial, bounded and based on accepted
// terrain changes. It never directly damages an actor or spawns an animal.
export const MAX_VOLUME_DISTURBANCES=16,VOLUME_DISTURBANCE_LIFETIME=6500;
const distance=(a,b)=>vlength(vsub(a,b));
export function recordVolumeDisturbance(match,point,strength=1){
 if(!match.volumeCombat||!Array.isArray(point)||point.length!==3||!point.every(Number.isFinite)||!Number.isFinite(strength)||strength<=0)return;
 const list=match.volumeCombat.disturbances??=[];
 const cave=volumeDepth(match.volumeWorld,point)>36,now=match.time,s=Math.min(1.5,strength);
 const old=list.find(e=>e.cave===cave&&distance(e.position,point)<36);
 if(old){old.position=[...point];old.at=now;old.strength=Math.min(1.5,old.strength*.55+s);}
 else {list.push({position:[...point],at:now,strength:s,cave});if(list.length>MAX_VOLUME_DISTURBANCES)list.shift();}
}
export function expireVolumeDisturbances(match){const list=match.volumeCombat.disturbances??[];match.volumeCombat.disturbances=list.filter(e=>match.time-e.at<VOLUME_DISTURBANCE_LIFETIME);}
export function nearbyVolumeDisturbance(match,enemy,radius,territory){
 const origin=enemy.actor.position;let best=null,score=0;
 for(const d of match.volumeCombat.disturbances??[]){
  if(d.cave!==enemy.cave||distance(enemy.home,d.position)>territory)continue;
  const range=radius*d.strength,dist=distance(origin,d.position),age=match.time-d.at;
  if(age<0||age>=VOLUME_DISTURBANCE_LIFETIME||dist>=range)continue;
  // Vibration fades in both distance and time. The creature will still
  // traverse actual geometry, never see or strike through closed rock.
  const value=(1-dist/range)*(1-age/VOLUME_DISTURBANCE_LIFETIME)*d.strength;
  if(value>score){best=d;score=value;}
 }
 return best;
}
