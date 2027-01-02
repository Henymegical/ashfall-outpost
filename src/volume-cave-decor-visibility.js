import {captureVolumeVisibilityLens,volumeVisibilityLensCompatible} from './volume-visibility-lens.js';
import {vnorm,vadd,vscale,vsub,vlength,vdot,sampleVolumeDensity,createVolumeSharedDensitySampler} from '../shared/simulation/planet-volume.js';
import {volumeCameraPointVisible} from './volume-surface-depth.js';
// Independent rock can be closer than the entire physical plant. Only
// sample the small real rooted body, never its camera-facing screen card.
export function caveDecorPhysicalSamples(p,camera){
 const up=vnorm(p.point),right=vnorm(vsub(camera.right,vscale(up,vdot(camera.right,up)))),height=p.type==='prism'?27:p.type==='mat'||p.type==='shale'||p.type==='mineral'?11:20;
 const root=vadd(p.point,vscale(p.normal??up,2.4));
 return [vadd(root,vscale(up,height*.55)),vadd(root,vscale(up,2)),vadd(root,vscale(up,height)),vadd(vadd(root,vscale(up,height*.52)),vscale(right,10)),vadd(vadd(root,vscale(up,height*.52)),vscale(right,-10))];
}
export function caveDecorPhysicalVisible(world,camera,p,ray=volumeCameraPointVisible,density=sampleVolumeDensity){
 return caveDecorPhysicalSamples(p,camera).some(point=>density(world,point)<0&&ray(world,camera,point));
}
// Reuse views only over a small camera movement. Unchecked new objects
// wait one bounded frame instead of leaking through a missing depth surface.
export function createCaveDecorVisibility(world,{maxChecks=24,ray=volumeCameraPointVisible}={}){
 const shared=ray===volumeCameraPointVisible?createVolumeSharedDensitySampler(world):null,density=shared?(_,point)=>shared(point):sampleVolumeDensity,physicalRay=shared?(w,c,p)=>volumeCameraPointVisible(w,c,p,density):ray;
 let camera=null,lens=null,revision=0,now=0,budget=0,sampled=0,hidden=0,limited=0;
 const valid=(record,p,far=false)=>record&&record.revision===revision&&volumeVisibilityLensCompatible(record.lens,lens,far)&&vlength(vsub(record.point,p.point))<1&&vlength(vsub(record.eye,camera.eye))<(far?10:4)&&vdot(record.view,camera.view)>(far?.997:.9994)&&Math.abs(record.scale-camera.scale)<(far?18:7)&&now-record.now<(far?180:125);
 return {begin(c,rev,time){camera=c;lens=captureVolumeVisibilityLens(c);revision=rev;now=time;budget=maxChecks;sampled=hidden=limited=0;},
  visible(p,sectionExposed=false){
   // Exterior camera still sees the same solid rock. Only an explicitly
   // prepared connected cutaway can expose art behind deliberately removed
   // roof geometry; an ordinary surface view never bypasses physical LOS.
   if(sectionExposed&&!camera?.interior)return true;
   if(!camera)return false;
   if(valid(p.physicalSight,p))return p.physicalSight.visible;
   if(budget<=0){limited++;return valid(p.physicalSight,p,true)?p.physicalSight.visible:false;}
   budget--;sampled++;const visible=caveDecorPhysicalVisible(world,camera,p,physicalRay,density);if(!visible)hidden++;
   p.physicalSight={visible,revision,now,point:[...p.point],eye:[...camera.eye],view:[...camera.view],scale:camera.scale,lens};return visible;
  },get metrics(){return {sampled,hidden,limited,...(shared?{lattice:shared.metrics()}:{})};}
 };
}
