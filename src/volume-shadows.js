import {volumeFogColor} from './volume-distance-fog.js';
import {volumeShadowGeometry,volumeShadowProjector} from './volume-shadow-geometry.js';
import {planetTangentBasis} from '../shared/simulation/planet-camera.js';
import {vlength,vsub,vnorm,vscale,vadd} from '../shared/simulation/planet-volume.js';
const MAX_DETAIL=72,MAX_NEW=5;
export function attachVolumeShadows(scene,state,anchor){
 // One batched low-depth layer. The terrain itself is on the background GL
 // canvas; shadows are projected against its world relief, below entities.
 const draw=scene.add.graphics().setDepth(9400).setName('volume-world-shadows'),cache=new WeakMap();
 function rough(point,p){const frame=planetTangentBasis(point),r=Math.max(p.w,p.h)*.5,ring=(scale,alpha)=>({alpha,points:Array.from({length:8},(_,i)=>vscale(vnorm(vadd(point,vadd(vscale(frame.right,Math.cos(i*Math.PI/4)*r*scale),vscale(frame.forward,Math.sin(i*Math.PI/4)*r*scale)))),vlength(point)+.5))});return [ring(1,.06),ring(.72,.17)];}

 function polygon(project,shape,alpha,fog){
  const points=project(shape.points);if(!points)return;draw.fillStyle(volumeFogColor(0x15141c,fog),shape.alpha*alpha).fillPoints(points,true,true);
 }
 state.drawVolumeShadows=time=>{
  draw.clear();let budget=MAX_NEW,visible=0,detailed=0;
  const pos=state.actor.position,project=volumeShadowProjector(state.camera),candidates=[];for(const p of scene.units)if(p.kind!=='belt'&&p.view?.visible&&p.view.alpha>.004&&p.hp!==0){const point=p.volumeApprox??p.volumeLastPoint??anchor(p),dx=point[0]-pos[0],dy=point[1]-pos[1],dz=point[2]-pos[2];candidates.push({p,d:dx*dx+dy*dy+dz*dz});}candidates.sort((a,b)=>a.d-b.d);
  for(const {p} of candidates){const point=p.volumeLastPoint??anchor(p),revision=p.volumeGroundRevision??0,signature=[p.x,p.y,p.w,p.h].join(':');let entry=cache.get(p);
   if(!entry||entry.rev!==revision||entry.signature!==signature){entry={rev:revision,signature,point,rough:rough(point,p)};cache.set(p,entry);}
   if(!entry.shapes&&budget>0&&detailed<MAX_DETAIL){budget--;entry.shapes=volumeShadowGeometry(state.world,entry.point,p.w,p.h,0);entry.readyAt=time;}
   const mix=entry.shapes?Math.max(0,Math.min(1,(time-entry.readyAt)/260)):0;
   if(mix<1)for(const shape of entry.rough)polygon(project,shape,p.view.alpha*(1-mix),p.volumeFog??0);
   if(entry.shapes){for(const shape of entry.shapes)polygon(project,shape,p.view.alpha*mix,p.volumeFog??0);detailed++;}
   visible++;
  }
  state.shadowMetrics={visible,candidates:candidates.length,detailed};
 };
 scene.events.once('shutdown',()=>draw.destroy());
}
