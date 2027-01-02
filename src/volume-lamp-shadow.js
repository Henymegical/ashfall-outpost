import {vnorm,vscale,vadd,vsub,vdot,vlength,planetSurfaceRadius,createVolumeLocalDensitySampler,VOLUME_CHUNK} from '../shared/simulation/planet-volume.js';
import {planetTangentBasis} from '../shared/simulation/planet-camera.js';
import {raycastVolumeContact} from '../shared/simulation/planet-volume-mesh.js';

export const LAMP_SHADOW_SIZE=17;
// A real nearby casing's world-oriented bounds. Only local shadow sampling
// uses this conservative hull; it does not change collisions or placement.
export function lampRayHitsBox(source,target,box){
 const d=vsub(target,source),o=vsub(source,box.center);let lo=.005,hi=.995;
 for(let i=0;i<3;i++){const a=vdot(o,box.axes[i]),b=vdot(d,box.axes[i]),h=box.half[i];if(Math.abs(b)<1e-8){if(Math.abs(a)>h)return false;continue;}let k=(-h-a)/b,j=(h-a)/b;if(k>j)[k,j]=[j,k];lo=Math.max(lo,k);hi=Math.min(hi,j);if(lo>hi)return false;}
 return true;
}
// A leaf crown or natural billboard rock uses a bounded world-space
// ellipsoid rather than its camera-facing rectangle or an opaque box.
export function lampRayHitsEllipsoid(source,target,hull){
 const d=vsub(target,source),o=vsub(source,hull.center);let a=0,b=0,c=-1;
 for(let i=0;i<3;i++){const scale=Math.max(.1,hull.half[i]),x=vdot(o,hull.axes[i])/scale,y=vdot(d,hull.axes[i])/scale;a+=y*y;b+=2*x*y;c+=x*x;}if(a<1e-10)return c<=0;const discriminant=b*b-4*a*c;if(discriminant<0)return false;const root=Math.sqrt(discriminant),near=(-b-root)/(2*a),far=(-b+root)/(2*a);return far>.005&&near<.995;
}
function insideLampHull(point,hull){const d=vsub(point,hull.center);if(hull.shape==='ellipsoid')return hull.axes.reduce((n,a,i)=>n+(vdot(d,a)/(hull.half[i]+1))**2,0)<=1;return hull.axes.every((axis,i)=>Math.abs(vdot(d,axis))<=hull.half[i]+1);}
export function lampPhysicalVisibility(world,source,radial,blockers=[],sample=createVolumeLocalDensitySampler(world)){
 const n=vnorm(radial),r=planetSurfaceRadius(world,n),hit=raycastVolumeContact(world,vscale(n,r+80),vscale(n,-1),180,sample);if(!hit)return 0;
 const target=vadd(hit.point,vscale(n,3.8)),delta=vsub(target,source),length=vlength(delta);if(length<5)return 1;if(sample(source)>0)return 0;
 for(const box of blockers){
  // The actual ground inside a casing is not visible. Retain its incident
  // field for the receiving model itself; only surfaces beyond that casing
  // receive its projected ground shadow.
  const inside=insideLampHull(target,box);
  if(!inside&&(box.shape==='ellipsoid'?lampRayHitsEllipsoid(source,target,box):lampRayHitsBox(source,target,box)))return 0;
 }
 const rock=raycastVolumeContact(world,source,vscale(delta,1/length),Math.max(4,length-4),sample);return !rock||rock.distance>=length-5?1:0;
}
export function buildLampShadowMask(world,{source,radius,blockers=[]},size=LAMP_SHADOW_SIZE){
 const frame=planetTangentBasis(source),span=radius*1.35,pixels=new Uint8Array(size*size),base=vscale(frame.up,world.radius),sample=createVolumeLocalDensitySampler(world);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const dx=(x/(size-1)*2-1)*span,dy=(y/(size-1)*2-1)*span;
  if(Math.hypot(dx,dy)>span*1.02){pixels[y*size+x]=255;continue;}
  const n=vnorm(vadd(base,vadd(vscale(frame.right,dx),vscale(frame.forward,dy))));pixels[y*size+x]=lampPhysicalVisibility(world,source,n,blockers,sample)?255:0;
 }
 return {pixels,size,span,right:frame.right,forward:frame.forward};
}
export function sampleLampShadow(mask,dx,dy){
 if(!mask)return 1;const N=mask.size,x=(dx/mask.span*.5+.5)*(N-1),y=(dy/mask.span*.5+.5)*(N-1);if(x<0||y<0||x>N-1||y>N-1)return 1;
 const ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy,at=(a,b)=>mask.pixels[Math.min(N-1,b)*N+Math.min(N-1,a)];
 return ((at(ix,iy)*(1-fx)+at(ix+1,iy)*fx)*(1-fy)+(at(ix,iy+1)*(1-fx)+at(ix+1,iy+1)*fx)*fy)/255;
}
// Edits far from the fixture cannot invalidate its mask. Use the same
// chunk revisions as mesh rebuilding (including adjacent boundary nodes).
export function lampLocalRevision(world,source,radius){const extent=radius*1.4+80,lo=source.map(v=>Math.floor((v-extent)/VOLUME_CHUNK)),hi=source.map(v=>Math.floor((v+extent)/VOLUME_CHUNK)),parts=[];for(let z=lo[2];z<=hi[2];z++)for(let y=lo[1];y<=hi[1];y++)for(let x=lo[0];x<=hi[0];x++){const id=x+':'+y+':'+z;parts.push(id+'='+String(world.revisions.get(id)??0));}return parts.join('|');}
