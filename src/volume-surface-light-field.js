import {vnorm,vdot} from '../shared/simulation/planet-volume.js';
import {planetTangentBasis} from '../shared/simulation/planet-camera.js';
// A single Gnomonic light field follows the physical planet near the actor.
// Every visible exterior light contributes; no nearest-eight cliff. The GL
// terrain samples the map in world coordinates, so it conforms to slopes.
export const SURFACE_LIGHT_SIZE=512,SURFACE_LIGHT_SPAN=3200;
export const surfaceLightFrame=(position,radius,span=SURFACE_LIGHT_SPAN)=>{const f=planetTangentBasis(position);return {radial:f.up,right:f.right,forward:f.forward,radius,span};};
export function surfaceLightXY(frame,point){const n=vnorm(point),d=vdot(n,frame.radial);if(d<=.01)return null;return [vdot(n,frame.right)*frame.radius/d,vdot(n,frame.forward)*frame.radius/d];}
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
export function surfaceLightFalloff(d){return Math.exp(-d*d*2.35)*(1-smooth((d-.7)/.6));}
export function createSurfaceLightField(size=SURFACE_LIGHT_SIZE){
 const pixels=new Uint8Array(size*size*4),accum=new Float32Array(size*size*3);let revision=0;
 return {size,pixels,build(frame,lights){accum.fill(0);pixels.fill(0);const unit=frame.span/size;let count=0;
  for(const light of lights){const q=surfaceLightXY(frame,light.position);if(!q||light.strength<=.001)continue;const cx=(q[0]/frame.span+.5)*size-.5,cy=(q[1]/frame.span+.5)*size-.5,r=Math.max(.5,light.radius/unit),extent=r*1.3,loX=Math.max(0,Math.floor(cx-extent)),hiX=Math.min(size-1,Math.ceil(cx+extent)),loY=Math.max(0,Math.floor(cy-extent)),hiY=Math.min(size-1,Math.ceil(cy+extent));if(loX>hiX||loY>hiY)continue;count++;
   for(let y=loY;y<=hiY;y++)for(let x=loX;x<=hiX;x++){const d=Math.hypot(x-cx,y-cy)/r;if(d>=1.3)continue;const fall=surfaceLightFalloff(d)*light.strength,i=(y*size+x)*3;for(let c=0;c<3;c++)accum[i+c]+=fall*light.color[c];}
  }
  // Saturate gently where several crystals overlap, without hard white
  // patches. Alpha stores validity, not illumination intensity.
  for(let i=0,j=0;i<pixels.length;i+=4,j+=3){for(let c=0;c<3;c++)pixels[i+c]=Math.round(255*Math.min(.55,accum[j+c]/(1+accum[j+c]*1.2)));pixels[i+3]=255;}
  return {frame,pixels,size,revision:++revision,count};
 }};
}
