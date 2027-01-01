import {vnorm,vadd,vscale,vdot,vsub,vlength,volumeDepth,sampleVolumeDensity} from '../shared/simulation/planet-volume.js';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
// One world-space pose feeds the terrain GL cubemap and the separate Phaser
// actor renderer. No view/camera direction enters the physical light pose.
export function resolveVolumeHeadlamp(world,position,camera,depth=volumeDepth(world,position),density=sampleVolumeDensity){
 const radial=vnorm(position),cut=camera.cutaway??0,active=camera.localLights!==false&&depth>22&&cut>.18;
 let source=vadd(position,vscale(radial,22)),inAir=false;
 if(active){inAir=density(world,source)<=0;if(!inAir){source=vadd(position,vscale(radial,12));inAir=density(world,source)<=0;}}
 return {source,heading:camera.headForward??[1,0,0],active,shadowActive:active&&inAir&&camera.caveShadows!==false&&depth>35&&cut>.42};
}
// CPU counterpart of the GLSL angular/radial response, for sprites in the
// independent graphics context. Only true cave geometry is ray-tested.
export function volumeCaveLightPower(lamp,point){
 if(!lamp?.active)return 0;const delta=vsub(point,lamp.source),d=vlength(delta);if(d>=260)return 0;
 const ray=vscale(delta,1/Math.max(.001,d)),heading=vnorm(vsub(lamp.heading,vscale(vnorm(lamp.source),.24))),beam=.42+.58*smooth(-.18,.82,vdot(ray,heading));
 return Math.exp(-d/145)*(1-smooth(185,260,d))*beam;
}
export function volumeCaveRayVisibility(world,source,point,density=sampleVolumeDensity){
 const delta=vsub(point,source),d=vlength(delta);if(d<16)return 1;const ray=vscale(delta,1/d);
 for(let t=8;t<d-6;t+=8)if(density(world,vadd(source,vscale(ray,t)))>3)return 0;
 return 1;
}
export function volumeCaveObjectTint(power){const p=clamp(power,0,1);return [.82+.18*p,.84+.15*p,.90+.06*p];}
// Budgeted, stable visibility estimates: at most four local actor rays per
// frame; the old estimate fades when source/target movement outruns it. This
// avoids one ray per animation frame and never changes the actor pose atlas.
export function createVolumeCaveExposure(world,{density=sampleVolumeDensity,clock=()=>performance.now()}={}){
 const cache=new WeakMap();let lamp=null,revision=0,budget=0,start=0,dt=16,metrics={sampled:0,used:0,blocked:0};
 return {begin(next,worldRevision,delta=16){lamp=next;revision=worldRevision;budget=4;start=clock();dt=clamp(delta,0,100);metrics={sampled:0,used:0,blocked:0};},get metrics(){return metrics;},sample(key,feet,height=12){
  const point=vadd(feet,vscale(vnorm(feet),height)),power=volumeCaveLightPower(lamp,point);
  if(!lamp?.active||power<=0)return volumeCaveObjectTint(0);
  if(!lamp.shadowActive||!key)return volumeCaveObjectTint(power);
  let e=cache.get(key);const changed=!e||e.revision!==revision||vlength(vsub(e.point,point))>12||vlength(vsub(e.source,lamp.source))>12;
  if(changed&&budget>0&&clock()-start<1.2){budget--;metrics.sampled++;const target=volumeCaveRayVisibility(world,lamp.source,point,density);e={point:[...point],source:[...lamp.source],revision,target,value:e?.value??target};cache.set(key,e);}
  if(!e)return volumeCaveObjectTint(power);metrics.used++;if(e.target<.5)metrics.blocked++;
  e.value+=(e.target-e.value)*(1-Math.exp(-dt/105));
  const reliability=e.revision===revision?(1-smooth(13,31,vlength(vsub(e.source,lamp.source))))*(1-smooth(13,31,vlength(vsub(e.point,point)))):0;
  return volumeCaveObjectTint(power*(1-reliability*(1-e.value)));
 }};
}
