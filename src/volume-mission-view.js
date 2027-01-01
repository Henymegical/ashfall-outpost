import {vadd,vsub,vscale,vlength,vnorm} from '../shared/simulation/planet-volume.js';
import {missionDepartureVisual} from '../shared/simulation/volume-mission-yard.js';

// Only a person who has just requested departure gets this brief, cosmetic
// observation framing. No actor, input mapping, distance setting or camera
// lock is changed; manual controls always take priority.
export const createVolumeMissionView=()=>({unitId:null,anchor:null,strength:0,waiting:0,seen:false});
export function beginVolumeMissionView(view,unitId){
 if(!unitId)return false;
 Object.assign(view,{unitId,waiting:0,seen:false});return true;
}
export function resetVolumeMissionView(view){Object.assign(view,createVolumeMissionView());}
export function advanceVolumeMissionView(view,{focus,unit,point,dt=16,manual=false,locked=false,baseZoom=1}){
 const frame=Math.max(1,Math.min(100,dt||16));
 if(locked){resetVolumeMissionView(view);return {focus,zoom:1};}
 if(manual)view.unitId=null;
 if(view.unitId){
  view.waiting+=frame;
  const valid=unit?.id===view.unitId&&unit.kind==='missionyard'&&unit.hp!==0&&point?.length===3&&point.every(Number.isFinite)&&vlength(vsub(point,focus))<420;
  if(valid&&unit.process==='departing'){
   view.seen=true;
   // Frame the visible art and the pad, not a fictional physical trajectory.
   const visual=missionDepartureVisual(unit);view.anchor=vadd(point,vscale(vnorm(point),57+visual.smoothLift*.66));
  }else if(view.seen||view.waiting>2500||(!valid&&unit))view.unitId=null;
 }
 const target=view.unitId&&view.seen ? .68 : 0;
 const a=1-Math.exp(-frame/(manual?85:target?300:235));
 view.strength+=(target-view.strength)*a;
 // Qualification/departure advance on authority time even if a software
 // renderer produces only a handful of frames. Catch the framing up to
 // the visible animation, while an actual manual override still wins.
 if(target&&unit?.process==='departing')view.strength=Math.max(view.strength,target*(1-Math.exp(-Math.max(0,Number(unit.elapsed)||0)/420)));
 if(view.strength<.001&&!target){view.strength=0;view.anchor=null;}
 const zoomLimit=Math.max(.35,Math.min(1,.76/Math.max(.01,baseZoom)));
 return {focus:view.anchor?vadd(focus,vscale(vsub(view.anchor,focus),view.strength)):focus,zoom:1-view.strength/.68*(1-zoomLimit)};
}
