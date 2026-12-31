import {caveSectionRoof} from '../shared/simulation/volume-cave-walk-slice.js';
import {planetScreenRay,projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
import {VOLUME_DIG_REACH,manualVolumeDigPlan,sampleVolumeDensity,vadd,vsub,vscale,vnorm,vlength,vdot} from '../shared/simulation/planet-volume.js';

// The active cut plane is the exact one used by the GPU and the section mesh.
// This is presentation-only: actual mining uses the same authoritative
// drill-to-rock ray as before, never the artificial camera cut itself.
export function roofSignedHeight(point,{center,height,slope=[0,0,0],rear=[0,0,0],aperture}){
 if(aperture?.roof)return vlength(point)-caveSectionRoof(aperture,point);
 const offset=vsub(point,center);
 return vlength(point)-vlength(center)-vdot(offset,slope)-Math.max(0,Math.min(100,vdot(offset,rear)))*.26-height;
}
export function roofRayEntry(ray,section,maxDistance=1400){
 if(!section)return null;const start=roofSignedHeight(ray.origin,section);
 if(start<=0)return {point:ray.origin,distance:0};
 let hi=24;
 while(hi<=maxDistance&&roofSignedHeight(vadd(ray.origin,vscale(ray.direction,hi)),section)>0)hi+=24;
 if(hi>maxDistance)return null;
 let lo=hi-24;for(let i=0;i<16;i++){const m=(lo+hi)/2;if(roofSignedHeight(vadd(ray.origin,vscale(ray.direction,m)),section)>0)lo=m;else hi=m;}
 return {point:vadd(ray.origin,vscale(ray.direction,hi)),distance:hi};
}
export function pickCaveRock(world,actor,camera,pointer,section,{reach=VOLUME_DIG_REACH,isVisible=()=>true}={}){
 if(!camera||!section||!pointer)return null;
 const ray=planetScreenRay(camera,pointer.x,pointer.y),entry=roofRayEntry(ray,section,1400+(ray.distanceOffset??0));if(!entry)return null;
 const head=vadd(actor.position,vscale(actor.frame.up,16));
 // The artificial roof may be solid; expose only geometry directly beneath
 // the real opening. If the ray falls on the cap, target the real blocking
 // wall nearest the cursor instead of tunnelling through the sliced rock.
 const below=vadd(entry.point,vscale(ray.direction,1.8));
 const screenHit=sampleVolumeDensity(world,below)<0?raycastVolume(world,below,ray.direction,220):null;
 const desired=screenHit?.point??entry.point,delta=vsub(desired,head),length=vlength(delta);
 if(length<3)return null;
 const direction=vnorm(delta),actual=raycastVolume(world,head,direction,reach);
 // If the screen-selected face is out of reach, show it in red; do not make
 // F mine some unrelated forward-facing wall. The server independently
 // checks the actual hit, reach and material when a reachable face is used.
 if(!actual){if(screenHit&&isVisible(screenHit.point))return {...screenHit,fromPointer:true,reachable:false};return null;}
 const point=projectPlanetPoint(camera,actual.point),pixelGap=point?Math.hypot(point.x-pointer.x,point.y-pointer.y):Infinity;
 const exact=screenHit&&vlength(vsub(screenHit.point,actual.point))<=10;
 // A cap click is valid only when the physical wall is visibly close to the
 // pointer. Never let far/occluded targets turn into a hidden excavation.
 if((exact||pixelGap<Math.max(18,18*(point?.scale??1)))&&isVisible(actual.point)){const {center}=manualVolumeDigPlan(world,actual);return {...actual,direction,fromPointer:true,reachable:vlength(vsub(center,actor.position))<=reach&&vlength(vsub(actual.point,actor.position))<=reach};}
 if(screenHit&&isVisible(screenHit.point))return {...screenHit,fromPointer:true,reachable:false};
 return null;
}
