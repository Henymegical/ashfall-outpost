import {surfaceHazardProfile,surfaceHazardState} from '../shared/simulation/surface-hazards.js';
import {projectSurface} from '../shared/simulation/terrain.js';
import {PixelBrush} from './pixel-brush.js';
import {nearCamera} from './render-culling.js';
import {graphicsSettings} from './graphics-settings.js';
const fract=x=>x-Math.floor(x);
export function paintSurfaceHazards(scene,hazards=[],time){
 const g=new PixelBrush(scene.effects);
 for(const h of hazards){
  const foot=projectSurface(h.x,h.y);if(!nearCamera(scene,foot.x,foot.y,135))continue;
  const profile=surfaceHazardProfile(h),state=surfaceHazardState(h,time),warning=state.phase==='warning',burst=state.phase==='burst',t=state.progress;
  const p=(x,y,z=0)=>projectSurface(h.x+x,h.y+y,z);
  const crack=[[-17,2],[-8,-7],[-2,-4],[5,-13],[13,-6],[17,2],[6,9],[0,6],[-8,10]].map(([x,y])=>p(x,y));
  g.fillStyle(0x282630).fillPoints(crack);g.lineStyle(2,0x514950).strokePoints(crack,true);
  const glow=warning||burst?profile.color:0x57595b;
  for(const [[a,b],[c,d]] of [[[-14,1],[-5,-2]],[[-5,-2],[2,-10]],[[-5,-2],[4,2]],[[4,2],[11,-4]],[[4,2],[8,7]]]){
   const x=p(a,b),y=p(c,d);g.lineStyle(1.6,glow,warning?.46+.45*t:burst?.94:.6).lineBetween(x.x,x.y,y.x,y.y);
  }
  if(!warning&&!burst)continue;
  // Sparse terrain-conforming boundary, not a projected oval. Warns even if
  // particles are disabled; the burst's exact legal range is always visible.
  for(let i=0;i<16;i++){
    const a=i*Math.PI/8,b=a+Math.PI/13,r=profile.radius,x=p(Math.cos(a)*r,Math.sin(a)*r),y=p(Math.cos(b)*r,Math.sin(b)*r);
    g.lineStyle(1.6,profile.color,warning?.38+t*.48:(1-t)*.7).lineBetween(x.x,x.y,y.x,y.y);
  }
  if(!graphicsSettings.enabled('particles'))continue;
  for(let i=0;i<14;i++){
   const age=fract(time*.0009+i*.618),a=i*2.399963,r=(burst?20+age*29:6+age*10),z=burst?Math.sin(age*Math.PI)*29+4:age*8;
   const q=p(Math.cos(a)*r,Math.sin(a)*r,z),size=h.kind==='plume'?3.2:1.6;
   g.fillStyle(i%3===0?0xffe6bf:profile.color,(1-age)*(burst?.85:.45)).fillRect(q.x-size/2,q.y-size/2,size,Math.max(1.6,size));
  }
 }
}
