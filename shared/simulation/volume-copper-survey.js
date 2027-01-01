import {baseVolumeDensity,planetSurfaceRadius,volumeGeology,volumeIceDistrict,vlength,vnorm,vscale,vsub,vadd} from './planet-volume.js';
// A landing survey identifies an already-existing weathered mineral province.
// This neither creates geology nor promises every rock at the bearing is ore.
// Selection uses only the original density, making it invariant to mining.
const candidateCache=new Map();
const radial=(a,d,r)=>[Math.cos(a)*Math.sin(d/r),Math.sin(a)*Math.sin(d/r),Math.cos(d/r)];
function routeProfiles(world,a){
 // Prefixes are shared by all nine range candidates on this bearing. A
 // wall-clock scan is done once per seed, never every frame or chunk.
 const samples=[{max:0,rough:0}];let prev=planetSurfaceRadius(world,[0,0,1]),max=0,rough=0;
 for(let t=32;t<=1440;t+=32){const n=radial(a,t,world.radius),h=planetSurfaceRadius(world,n),point=vscale(n,h);if(world.entrances.some(m=>vlength(vsub(m.surface,point))<102))break;
  const slope=Math.abs(h-prev)/32;max=Math.max(max,slope);rough+=slope*slope;prev=h;samples.push({max,rough});}
 return samples;
}
function siteSamples(world,n){
 const east=vnorm([-n[1],n[0],0]),north=vnorm(vsub([0,0,1],vscale(n,n[2]))),h=planetSurfaceRadius(world,n);let shallow=0,total=0,relief=0;
 for(let x=-32;x<=32;x+=16)for(let y=-32;y<=32;y+=16){const q=vnorm(vadd(n,vscale(vadd(vscale(east,x),vscale(north,y)),1/world.radius))),at=planetSurfaceRadius(world,q);relief=Math.max(relief,Math.abs(at-h));
  for(const z of [8,24,40]){const p=vscale(q,at-z);if(volumeGeology(world,p)==='cuprite'&&baseVolumeDensity(world,p)>4){total++;if(z===8)shallow++;}}
 }
 return {total,shallow,relief};
}
export function volumeCopperSurvey(world){
 if(candidateCache.has(world.seed))return candidateCache.get(world.seed);
 const ice=volumeIceDistrict(world),candidates=[],routes=Array.from({length:32},(_,i)=>routeProfiles(world,i*Math.PI/16));
 for(const distance of [800,880,960,1040,1120,1200,1280,1360,1440])for(let i=0;i<32;i++){
  const angle=i*Math.PI/16,n=radial(angle,distance,world.radius),center=vscale(n,planetSurfaceRadius(world,n));
  if(vlength(vsub(center,ice.center))<320||world.entrances.some(m=>vlength(vsub(center,m.surface))<220))continue;
  const prefix=routes[i][Math.floor(distance/32)];if(!prefix||prefix.max>.65)continue;const route={max:prefix.max,rough:prefix.rough/(distance/32)};
  const samples=siteSamples(world,n);if(samples.total<30||samples.shallow<6||samples.relief>35)continue;
  candidates.push({radial:n,center,distance,range:100,samples,route,score:distance*.018+route.max*20+route.rough*28+samples.relief*.25-samples.total*.22-samples.shallow*.28});
 }
 candidates.sort((a,b)=>a.score-b.score);const best=candidates[0]??null;
 const result=best?Object.freeze({...best,radial:Object.freeze(best.radial),center:Object.freeze(best.center),samples:Object.freeze(best.samples),route:Object.freeze(best.route)}):null;
 candidateCache.set(world.seed,result);if(candidateCache.size>32)candidateCache.delete(candidateCache.keys().next().value);return result;
}
