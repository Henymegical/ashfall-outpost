import {volumeShadowGeometry} from './volume-shadow-geometry.js';
import {projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {vlength,vsub} from '../shared/simulation/planet-volume.js';
const MAX_SHADOWS=72,MAX_NEW=5;
export function attachVolumeShadows(scene,state,anchor){
 // One batched low-depth layer. The terrain itself is on the background GL
 // canvas; shadows are projected against its world relief, below entities.
 const draw=scene.add.graphics().setDepth(9400).setName('volume-world-shadows'),cache=new WeakMap();let candidates=[],last=-Infinity;
 function prepare(time){
  if(time-last<120)return;last=time;const pos=state.actor.position;
  candidates=scene.units.filter(p=>p.kind!=='belt'&&p.view?.visible&&p.hp!==0).map(p=>({p,d:vlength(vsub(p.volumeApprox??anchor(p),pos))})).sort((a,b)=>a.d-b.d).slice(0,MAX_SHADOWS).map(a=>a.p);
 }
 function polygon(shape,alpha){
  const points=shape.points.map(p=>projectPlanetPoint(state.camera,p));if(points.some(p=>!p))return;
  if(points.every(p=>p.x< -30)||points.every(p=>p.x>state.camera.width+30)||points.every(p=>p.y< -30)||points.every(p=>p.y>state.camera.height+30))return;
  draw.fillStyle(0x15141c,shape.alpha*alpha).fillPoints(points,true,true);
 }
 state.drawVolumeShadows=time=>{
  draw.clear();if((state.frameDepth??0)>40)return;prepare(time);let budget=MAX_NEW,visible=0;
  for(const p of candidates){if(!p.view?.visible||p.hp===0)continue;const revision=state.worldEditRevision??0;let entry=cache.get(p);if(!entry||entry.rev!==revision||entry.signature!==[p.x,p.y,p.w,p.h].join(':')){if(!budget)continue;budget--;const point=anchor(p);entry={rev:revision,signature:[p.x,p.y,p.w,p.h].join(':'),shapes:volumeShadowGeometry(state.world,point,p.w,p.h,p.artHeight??30)};cache.set(p,entry);}
   for(const shape of entry.shapes)polygon(shape,p.view.alpha);visible++;
  }
  state.shadowMetrics={visible,candidates:candidates.length};
 };
 scene.events.once('shutdown',()=>draw.destroy());
}
