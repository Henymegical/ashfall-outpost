import {sampleLampShadow} from './volume-lamp-shadow.js';
import {vdot} from '../shared/simulation/planet-volume.js';
import {volumeCachedRadial} from '../shared/simulation/volume-spatial-memo.js';
import {planetTangentBasis} from '../shared/simulation/planet-camera.js';
// A single Gnomonic light field follows the physical planet near the actor.
// Every visible exterior light contributes; no nearest-eight cliff. The GL
// terrain samples the map in world coordinates, so it conforms to slopes.
export const SURFACE_LIGHT_SIZE=512,SURFACE_LIGHT_SPAN=3200;
export const surfaceLightFrame=(position,radius,span=SURFACE_LIGHT_SPAN)=>{const f=planetTangentBasis(position);return {radial:f.up,right:f.right,forward:f.forward,radius,span};};
export function surfaceLightXY(frame,point){const n=volumeCachedRadial(point),d=vdot(n,frame.radial);if(d<=.01)return null;return [vdot(n,frame.right)*frame.radius/d,vdot(n,frame.forward)*frame.radius/d];}
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
export function surfaceLightFalloff(d){return Math.exp(-d*d*2.35)*(1-smooth((d-.7)/.6));}
export function surfaceLightSignature(frame,lights){return [frame.radius,frame.span,...frame.radial.map(v=>Math.round(v*100000)),...frame.right.map(v=>Math.round(v*100000)),...frame.forward.map(v=>Math.round(v*100000)),...lights.map(l=>[...l.position.map(Math.round),Math.round(l.strength*512),Math.round(l.radius*4),...l.color.map(c=>Math.round(c*255)),l.occlusion?.revision??0,Math.round((l.occlusionWeight??1)*32)].join(':'))].join('|');}
export function createSurfaceLightField(size=SURFACE_LIGHT_SIZE){
 const pixels=new Uint8Array(size*size*4),accum=new Float32Array(size*size*3);let revision=0,last=null,lastKey='';
 return {size,pixels,build(frame,lights){
  // Sub-texel/intensity differences are not visually meaningful. Preserve a
  // settled field and avoid re-uploading its 1 MiB texture every refresh.
  const key=surfaceLightSignature(frame,lights);
  if(last&&key===lastKey)return last;lastKey=key;accum.fill(0);pixels.fill(0);const unit=frame.span/size;let count=0;
  for(const light of lights){const q=surfaceLightXY(frame,light.position);if(!q||light.strength<=.001)continue;const cx=(q[0]/frame.span+.5)*size-.5,cy=(q[1]/frame.span+.5)*size-.5,r=Math.max(.5,light.radius/unit),extent=r*1.3,loX=Math.max(0,Math.floor(cx-extent)),hiX=Math.min(size-1,Math.ceil(cx+extent)),loY=Math.max(0,Math.floor(cy-extent)),hiY=Math.min(size-1,Math.ceil(cy+extent));if(loX>hiX||loY>hiY)continue;count++;const mask=light.occlusion,rx=mask?vdot(frame.right,mask.right):0,ry=mask?vdot(frame.forward,mask.right):0,fx=mask?vdot(frame.right,mask.forward):0,fy=mask?vdot(frame.forward,mask.forward):0;
   for(let y=loY;y<=hiY;y++)for(let x=loX;x<=hiX;x++){const d=Math.hypot(x-cx,y-cy)/r;if(d>=1.3)continue;const dx=(x-cx)*unit,dy=(y-cy)*unit,visibility=mask?1-.88*(light.occlusionWeight??1)*(1-sampleLampShadow(mask,dx*rx+dy*ry,dx*fx+dy*fy)):1;const fall=surfaceLightFalloff(d)*light.strength*visibility,i=(y*size+x)*3;for(let c=0;c<3;c++)accum[i+c]+=fall*light.color[c];}
  }
  // Saturate gently where several crystals overlap, without hard white
  // patches. Alpha stores validity, not illumination intensity.
  for(let i=0,j=0;i<pixels.length;i+=4,j+=3){for(let c=0;c<3;c++)pixels[i+c]=Math.round(255*Math.min(.55,accum[j+c]/(1+accum[j+c]*1.2)));pixels[i+3]=255;}
  return last={frame,pixels,size,revision:++revision,count};
 }};
}

// CPU sampling for reflected colour on authored sprites. Same gnomonic
// chart, texel center and bilinear interpolation as the world GL sampler.
export function sampleSurfaceLight(field,point){
 if(!field?.count)return [0,0,0];const q=surfaceLightXY(field.frame,point);if(!q)return [0,0,0];const size=field.size,x=(q[0]/field.frame.span+.5)*size-.5,y=(q[1]/field.frame.span+.5)*size-.5;if(x<-.5||y<-.5||x>size-.5||y>size-.5)return [0,0,0];
 const ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy,clamp=i=>Math.max(0,Math.min(size-1,i)),at=(a,b)=>(clamp(b)*size+clamp(a))*4,p=field.pixels,a=at(ix,iy),b=at(ix+1,iy),c=at(ix,iy+1),d=at(ix+1,iy+1);
 return [0,1,2].map(k=>((p[a+k]*(1-fx)+p[b+k]*fx)*(1-fy)+(p[c+k]*(1-fx)+p[d+k]*fx)*fy)/255);
}
export const localSurfaceLightGLSL=()=>`
uniform sampler2D uLocalField;uniform float uLocalActive,uLocalRadius,uLocalSpan;uniform vec3 uLocalRadial,uLocalRight,uLocalForward;
vec3 localSurfaceLight(vec3 point){if(uLocalActive<.5)return vec3(0.);vec3 n=normalize(point);float f=dot(n,uLocalRadial);if(f<=.01)return vec3(0.);vec2 uv=vec2(dot(n,uLocalRight),dot(n,uLocalForward))*uLocalRadius/(f*uLocalSpan)+.5;if(uv.x<=0.||uv.x>=1.||uv.y<=0.||uv.y>=1.)return vec3(0.);return texture2D(uLocalField,uv).rgb;}
`;
export const localLampFacingGLSL=()=>`
uniform vec4 uLampSources[8];uniform int uLampCount;
float localLampFacing(vec3 point,vec3 normal){float weight=0.,face=0.;for(int i=0;i<8;i++){if(i>=uLampCount)break;vec3 d=uLampSources[i].xyz-point;float r=length(d),a=r/max(1.,uLampSources[i].w);if(a>1.5)continue;float w=exp(-a*a*2.35);weight+=w;face+=w*max(0.,dot(normal,d/max(1.,r)));}return mix(1.,.52+.78*face/max(.001,weight),clamp(weight,0.,1.));}
`;
// CPU field already exists for the independent terrain GL context. This
// texture mirrors the same bytes in Phaser only when its revision changes.
export function createSurfaceLightTexture(gl){
 const texture=gl.createTexture();gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texture);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([0,0,0,255]));for(const p of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,p,gl.LINEAR);for(const p of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,p,gl.CLAMP_TO_EDGE);
 let size=1,revision=-1,field=null,uploads=0;
 return {texture,get field(){return field;},get metrics(){return {size,revision,uploads,count:field?.count??0};},update(next){field=next?.count?next:null;if(!field||field.revision===revision)return;gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,texture);if(size!==field.size){size=field.size;gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,size,size,0,gl.RGBA,gl.UNSIGNED_BYTE,field.pixels);}else gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,size,size,gl.RGBA,gl.UNSIGNED_BYTE,field.pixels);gl.activeTexture(gl.TEXTURE0);revision=field.revision;uploads++;},destroy(){gl.deleteTexture(texture);field=null;}};
}
export function bindLocalSurfaceLight(gl,u,mirror,unit=1,lamps=[]){gl.uniform1i(u.LocalField,unit);const field=mirror?.field;gl.uniform1f(u.LocalActive,field?.count?1:0);const n=field?.count?Math.min(lamps.length,8):0;gl.uniform1i(u.LampCount,n);if(n){const data=new Float32Array(32);for(let i=0;i<n;i++)data.set([...lamps[i].source,lamps[i].radius],i*4);gl.uniform4fv(u.LampSources,data);}if(!field?.count)return;const f=field.frame;gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,mirror.texture);gl.activeTexture(gl.TEXTURE0);gl.uniform1f(u.LocalRadius,f.radius);gl.uniform1f(u.LocalSpan,f.span);gl.uniform3fv(u.LocalRadial,f.radial);gl.uniform3fv(u.LocalRight,f.right);gl.uniform3fv(u.LocalForward,f.forward);}
