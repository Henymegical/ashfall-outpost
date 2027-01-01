import {planetDistance} from '../shared/simulation/planet-sphere.js';
import {VOLUME_RADIUS} from '../shared/simulation/planet-volume.js';
const valid=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
// Warning lead time is conservative UI guidance, never a pathfinder or a
// promised arrival. It follows the real encounter focus whether core or
// industrial district, plus the explorer's recorded cave route when known.
export function volumeRaidReturn({focus,position,depth=0,trail=null}={}){
 if(!valid(focus?.position)||!valid(position))return {window:depth>=22?90:18,distance:null,cave:depth>=22,label:depth>=22?'В недрах · проверь путь наверх':''};
 const cave=depth>=22,known=cave&&trail?.known&&valid(trail.surface)&&Number.isFinite(trail.length)&&trail.length>=0;
 const surfaceDistance=planetDistance(known?trail.surface:position,focus.position,VOLUME_RADIUS);
 if(cave&&!known)return {window:Math.min(180,Math.max(90,Math.ceil(surfaceDistance/100)+45)),distance:null,cave,label:'В недрах · обратный путь не записан'};
 if(cave){const distance=Math.ceil(trail.length+surfaceDistance);return {window:Math.min(180,Math.max(45,Math.ceil(trail.length/70+surfaceDistance/100)+35)),distance,cave,label:'До цели по журналу ≈ '+distance+' м'};}
 const distance=Math.round(surfaceDistance);return {window:Math.min(120,Math.max(18,Math.ceil(surfaceDistance/100)+18)),distance,cave,label:''};
}
