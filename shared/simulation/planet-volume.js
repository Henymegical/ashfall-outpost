import {RIFT_PROFILE,createRiftFacility,riftFacilityDensity,riftStructureProtected} from './volume-rift-facility.js';
import {volumeIndustrialGeologyPlan} from './volume-industrial-geology-plan.js';
// Canonical compact planet for the actual Exostratum migration. All material,
// empty space, caves and excavation use stable lattice addresses in one
// XYZ volume. A chart is never an address for underground simulation.
// Positive density is solid rock, negative density is traversable air.
export const VOLUME_RADIUS=3072,VOLUME_VOXEL=16,VOLUME_CHUNK_CELLS=16,VOLUME_CHUNK=VOLUME_VOXEL*VOLUME_CHUNK_CELLS;
export const VOLUME_CORE_RADIUS=740,VOLUME_MAX_DIG_HEAT=660,VOLUME_DIG_REACH=78;
const REGION=320,MAX_FEATURE_CACHE=128,MAX_DENSITY_CHUNKS=48,MAX_EDIT_NODES=2000000,MAX_BASE_NODES=90000;
const clamp=(a,b,c)=>Math.max(b,Math.min(c,a)),smooth=a=>{a=clamp(a,0,1);return a*a*(3-2*a);};
export const vdot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const vadd=(a,b)=>a.map((v,i)=>v+b[i]);
export const vsub=(a,b)=>a.map((v,i)=>v-b[i]);
export const vscale=(a,k)=>a.map(v=>v*k);
export const vlength=a=>Math.hypot(...a);
export const vnorm=a=>{const l=vlength(a);return l>1e-8?vscale(a,1/l):[0,0,1];};
const vec=k=>k.split(':').map(Number),key=(x,y,z)=>x+':'+y+':'+z;
export const volumeCellKey=p=>key(...p.map(v=>Math.floor(v/VOLUME_VOXEL)));
export const volumeChunkKey=p=>key(...p.map(v=>Math.floor(v/VOLUME_CHUNK)));
const hash=(seed,x,y,z)=>{let h=(seed>>>0)^Math.imul(x,0x45d9f3b)^Math.imul(y,0x27d4eb2d)^Math.imul(z,0x165667b1);h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b);return(h^(h>>>16))>>>0;};
const random=(seed,x,y,z)=>hash(seed,x,y,z)/4294967295;
function noise(seed,x,y,z,scale){
 const a=x/scale,b=y/scale,c=z/scale,i=Math.floor(a),j=Math.floor(b),k=Math.floor(c),u=smooth(a-i),v=smooth(b-j),w=smooth(c-k),mix=(p,q,t)=>p+(q-p)*t;
 return mix(mix(mix(random(seed,i,j,k),random(seed,i+1,j,k),u),mix(random(seed,i,j+1,k),random(seed,i+1,j+1,k),u),v),mix(mix(random(seed,i,j,k+1),random(seed,i+1,j,k+1),u),mix(random(seed,i,j+1,k+1),random(seed,i+1,j+1,k+1),u),v),w);
}
export function planetSurfaceRadius(world,radial){
 const n=vnorm(radial),p=vscale(n,world.radius),h=(noise(world.seed,...p,540)-.5)*155+(noise(world.seed^0x711ca,...p,190)-.5)*58+(noise(world.seed^0x701ad,...p,78)-.5)*19;
 const nearSpawn=world.radius*Math.acos(clamp(n[2],-1,1)),blend=smooth((nearSpawn-95)/170);
 return world.radius+h*blend;
}
export function volumeDepth(world,p){const r=vlength(p);return planetSurfaceRadius(world,p)-r;}
export function volumeTemperature(world,p){
 const r=vlength(p),depth=Math.max(0,volumeDepth(world,p)),inner=smooth((world.coreRadius+550-r)/550);
 return -32+depth*.055+1350*inner;
}
export const volumeGravity=(p,magnitude=9.81)=>vscale(vnorm(p),-magnitude);
const tangentAt=(n,axis)=>vnorm(vsub(axis,vscale(n,vdot(n,axis))));
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export function naturalMouth(world,radial=null,index=0){
 const n=radial?vnorm(radial):vnorm([.072,.048,1]),surface=vscale(n,planetSurfaceRadius(world,n));
 const base=tangentAt(n,Math.abs(n[0])>.90?[0,1,0]:[1,0,0]),normal=vnorm(cross(n,base)),angle=index?random(world.seed^0x9b21,index,1,0)*Math.PI*2:0;
 const tangent=vnorm(vadd(vscale(base,Math.cos(angle)),vscale(normal,Math.sin(angle))));
 const lengthScale=index?.85+random(world.seed,index,7,9)*.35:1,depthScale=index?.75+random(world.seed,index,9,7)*.30:1;
 const lateralAxis=vnorm(cross(n,tangent));
 const point=(arc,depth,lateral=0)=>{const distance=lateral===0?arc:Math.hypot(arc,lateral),a=distance*lengthScale/world.radius,heading=lateral===0?tangent:vnorm(vadd(vscale(tangent,arc),vscale(lateralAxis,lateral))),direction=vadd(vscale(n,Math.cos(a)),vscale(heading,Math.sin(a)));return vscale(direction,planetSurfaceRadius(world,direction)-depth*depthScale);};
 // The entrance is an ordinary sloped passage in the same rock, not a
 // vertical shaft: every section is deliberately traversable both ways.
 const tunnel=[point(0,-28),point(72,0),point(175,42),point(290,85),point(410,132),point(535,181),point(660,225)];
 const last=tunnel.at(-1),up=vnorm(last),side=vnorm(cross(tangent,up)),chamber=vadd(last,vscale(up,45));
 const lobes=[{center:vadd(vadd(last,vscale(side,82)),vscale(up,21)),r:64,rh:83},{center:vadd(vadd(last,vscale(side,-76)),vscale(up,17)),r:60,rh:73}];
 // The outpost's nearby entrance is a stable teaching/exploration network:
 // retain its familiar approach, then open a real loop, a side chamber and
 // a winding descent. Coordinates are physical cave centerlines, not scene
 // changes or a navigational overlay. Remote mouths keep their own geometry.
 const branch=(id,path,at,vertical,width)=>({id,path,chamber:{center:vadd(at,vscale(vnorm(at),vertical-24)),r:vertical,rh:width}});
 const branches=index===0?[
  branch('loop',[tunnel[3],point(318,108,100),point(420,148,220),point(535,174,155),tunnel[5]],point(420,148,220),70,91),
  branch('side',[tunnel[4],point(460,157,-110),point(470,193,-240),point(550,225,-345)],point(550,225,-345),74,105),
  branch('deep',[last,point(785,271,-68),point(910,321,-154),point(1020,368,-48),point(1150,415,65)],point(1150,415,65),88,122)
 ]:[];
 return {id:'mouth:'+index,index,radial:n,surface,approach:point(-75,0),tunnel,chamber,lobes,branches,entry:{forward:tangent,side:lateralAxis,lengthScale,depthScale}};
}
export function generateVolumeEntrances(world){
 const result=[naturalMouth(world)],golden=2.399963229728653,offset=random(world.seed,5,7,3)*Math.PI*2;
 // Deterministic, widely distributed natural entrances all belong to the same
 // density field. They are actual open rock and have no transition trigger.
 for(let i=0;i<15;i++){
  const z=1-2*(i+.5)/15,r=Math.sqrt(1-z*z),a=i*golden+offset,n=[r*Math.cos(a),r*Math.sin(a),z];
  if(vdot(n,result[0].radial)>.94)continue;result.push(naturalMouth(world,n,i+1));
 }
 return result;
}
function segmentDistanceSquared(p,a,b){
 const d=vsub(b,a),v=vsub(p,a),l=vdot(d,d),t=l?clamp(vdot(v,d)/l,0,1):0;return vdot(vsub(v,vscale(d,t)),vsub(v,vscale(d,t)));
}
function featureNode(world,x,y,z){
 const h=hash(world.seed^0x50c11,x,y,z),center=[x*REGION+REGION*(.24+.52*random(world.seed^11,x,y,z)),y*REGION+REGION*(.24+.52*random(world.seed^23,x,y,z)),z*REGION+REGION*(.24+.52*random(world.seed^37,x,y,z))],r=vlength(center);
 if(r>world.radius-100||r<world.coreRadius+120)return null;
 return {center,radius:42+(h%57),h};
}
function mouthProtectionSegments(mouth){
 const out=[],add=(a,b)=>{const axis=vsub(b,a);out.push({a,b,axis,length2:vdot(axis,axis)});};
 for(let i=1;i<mouth.tunnel.length;i++)add(mouth.tunnel[i-1],mouth.tunnel[i]);
 add(mouth.chamber,mouth.chamber);for(const lobe of mouth.lobes)add(lobe.center,lobe.center);
 for(const branch of mouth.branches??[]){for(let i=1;i<branch.path.length;i++)add(branch.path[i-1],branch.path[i]);add(branch.chamber.center,branch.chamber.center);}
 return out;
}
function protectedSegmentDistance(p,s){
 const x=p[0]-s.a[0],y=p[1]-s.a[1],z=p[2]-s.a[2],d=s.axis;
 const t=s.length2?clamp((x*d[0]+y*d[1]+z*d[2])/s.length2,0,1):0;
 const a=x-d[0]*t,b=y-d[1]*t,c=z-d[2]*t;
 return a*a+b*b+c*c;
}
function featureList(world,chunk){
 if(world.features.has(chunk)){const f=world.features.get(chunk);world.features.delete(chunk);world.features.set(chunk,f);return f;}
 const c=vec(chunk).map(v=>v*VOLUME_CHUNK+VOLUME_CHUNK/2),index=c.map(v=>Math.floor(v/REGION)),features=[],margin=VOLUME_CHUNK/2+125;
 const relevant=(a,b,r)=>[0,1,2].every(k=>Math.min(a[k],b[k])-r<=c[k]+margin&&Math.max(a[k],b[k])+r>=c[k]-margin);
 for(let z=index[2]-2;z<=index[2]+2;z++)for(let y=index[1]-2;y<=index[1]+2;y++)for(let x=index[0]-2;x<=index[0]+2;x++){
  const a=featureNode(world,x,y,z);if(!a)continue;
  if(relevant(a.center,a.center,a.radius))features.push({a:a.center,b:a.center,r:a.radius});
  for(const [dx,dy,dz] of [[1,0,0],[0,1,0],[0,0,1]]){
   const b=featureNode(world,x+dx,y+dy,z+dz);if(!b)continue;
   // Deterministic network: rooms and passages occupy one physical volume.
   // Edges are actual carved tubes, not portal links or level switches.
   const h=hash(world.seed^0x38d5a,x*3+dx,y*3+dy,z*3+dz);
   if(h%100>58)continue;
   const r=28+h%23;if(relevant(a.center,b.center,r))features.push({a:a.center,b:b.center,r});
  }
 }
 for(const mouth of world.entrances){
  for(let i=1;i<mouth.tunnel.length;i++){
   const a=mouth.tunnel[i-1],b=mouth.tunnel[i],r=43,rh=[54,58,66,59,70,62][i-1];
   if(relevant(a,b,rh))features.push({a,b,r,rh,mouth:mouth.id});
  }
  const last=mouth.chamber,r=88,rh=112;if(relevant(last,last,rh))features.push({a:last,b:last,r,rh,mouth:mouth.id});
  for(const lobe of mouth.lobes)if(relevant(lobe.center,lobe.center,lobe.rh))features.push({a:lobe.center,b:lobe.center,r:lobe.r,rh:lobe.rh,mouth:mouth.id});
  for(const branch of mouth.branches??[]){
   for(let i=1;i<branch.path.length;i++){const a=branch.path[i-1],b=branch.path[i],r=43,rh=[62,70,65,68][i-1]??68;if(relevant(a,b,rh))features.push({a,b,r,rh,mouth:mouth.id});}
   const room=branch.chamber;if(relevant(room.center,room.center,room.rh))features.push({a:room.center,b:room.center,r:room.r,rh:room.rh,mouth:mouth.id});
  }
 }
 features.protectedMouths=world.entrances.filter(m=>features.some(f=>f.mouth===m.id));
 // Protection is exactly zero 180 units from a centerline. The chunk's
 // half-size plus its existing 125-unit margin +55 covers every segment
 // that can contribute to ANY density node in the chunk, incl. boundaries.
 // Cache the local bounds and axis once instead of allocating vectors for
 // every segment of an entire long branched cave at every lattice node.
 features.protectedSegments=features.protectedMouths.flatMap(mouthProtectionSegments).filter(s=>relevant(s.a,s.b,55));
 world.features.set(chunk,features);if(world.features.size>MAX_FEATURE_CACHE)world.features.delete(world.features.keys().next().value);return features;
}
export function baseVolumeDensity(world,p,features=null){
 const r=vlength(p);if(r<world.coreRadius)return 64;
 const shell=planetSurfaceRadius(world,p)-r;if(shell<-90)return -64;
 const authored=world.riftFacility?riftFacilityDensity(world.riftFacility,p,shell):null;if(authored!==null)return clamp(authored,-64,64);
 let density=shell;
 // Only one named geological entrance is guaranteed. Other cavities become
 // exposed naturally when erosion or the player opens the actual rock.
 const list=features??featureList(world,volumeChunkKey(p));
 // A low bedrock outcrop frames the eroded entrance. It is actual density
 // on the same planet, not an entrance model. The swept tunnel below will
 // carve the crown and preserve its original air and vertical clearance.
 // Keep the deposit local, with weathered shoulders and a rounded rock brow
 // behind the opening, so the mouth is an opening in a slope rather than a
 // hole in an otherwise flat field.
 if(shell<32)for(const mouth of list.protectedMouths??[]){
  if(!mouth.entry)continue;
  const {forward,side,lengthScale}=mouth.entry,offset=vsub(p,mouth.surface),along=vdot(offset,forward)/lengthScale,across=vdot(offset,side)/lengthScale;
  if(along<-18||along>275||Math.abs(across)>132)continue;
  const window=smooth((along+18)/72)*(1-smooth((along-232)/43))*(1-smooth((Math.abs(across)-70)/62));
  const shoulder=smooth((Math.abs(across)-26)/35),brow=smooth((along-63)/67),variation=.88+.12*Math.sin(across*.047+along*.024+mouth.index);
  const raised=window*(22*shoulder+56*brow*(1-.46*shoulder))*variation*(1-smooth((shell-12)/20));
  density=Math.max(density,shell+raised);
 }
 // Protect the terrain underneath the starter ramp from unrelated random
 // cavities. The chamber itself joins the network at a normal floor level.
 // Excavation edits still apply afterwards and can open new connections.
 let protection=0;
 const segments=list.protectedSegments??(list.protectedMouths??world.entrances.filter(m=>list.some(f=>f.mouth===m.id))).flatMap(mouthProtectionSegments);
 if(segments.length){let d=Infinity;for(const s of segments)d=Math.min(d,protectedSegmentDistance(p,s));
  protection=1-smooth((Math.sqrt(d)-125)/55);
 }
 for(const f of list){
  // cheap finite bounding test before exact point-to-segment distance
  const bound=f.rh??f.r;
  if(p.some((v,i)=>v<Math.min(f.a[i],f.b[i])-bound-64||v>Math.max(f.a[i],f.b[i])+bound+64))continue;
  let cave;
  if(f.rh){
   const axis=vsub(f.b,f.a),l=vdot(axis,axis),t=l?clamp(vdot(vsub(p,f.a),axis)/l,0,1):0,center=vadd(f.a,vscale(axis,t)),delta=vsub(p,center);
   const vertical=vdot(delta,vnorm(center)),horizontal=Math.max(0,vdot(delta,delta)-vertical*vertical);
   // Uneven low arch and wider lateral rock, while preserving the original
   // safe vertical floor. Gentle millimetre-scale variation is geological.
   const rough=(noise(world.seed^0x84b1,...p,55)-.5)*5;
   cave=(Math.sqrt(horizontal/(f.rh*f.rh)+vertical*vertical/(f.r*f.r))-1)*f.r+rough;
  }else cave=Math.sqrt(segmentDistanceSquared(p,f.a,f.b))-f.r;
  density=Math.min(density,f.mouth?cave:cave+(64-cave)*protection);
 }
 // Expose an eroded, directional approach above the existing tunnel. This
 // only removes stone in a small surface-local wedge; the true tunnel floor,
 // roof further inside and the underground network remain authoritative.
 // Longitudinal grade and side talus meet the undisturbed surface at zero
 // depth instead of presenting a round vertical hole to the approaching actor.
 for(const mouth of list.protectedMouths??[]){
  if(!mouth.entry||shell>70)continue;
  const {forward,side,lengthScale,depthScale}=mouth.entry,offset=vsub(p,mouth.surface),along=vdot(offset,forward)/lengthScale,across=vdot(offset,side)/lengthScale;
  if(along<-130||along>144||Math.abs(across)>100)continue;
  const bend=5*Math.sin(along*.023+mouth.index),width=52+9*Math.sin(along*.035+mouth.index*.8),edge=Math.abs(across-bend),grade=clamp((along+130)/206,0,1)*46*depthScale;
  const taper=1-smooth((along-76)/68),floorDepth=grade*taper*Math.max(0,1-Math.pow(edge/width,2.1));
  if(floorDepth>.1)density=Math.min(density,shell-floorDepth);
 }
 // Mineral-weathered chamber walls have coherent roughness, not a voxel
 // checkerboard. Keep boundary values world-locked across chunk seams.
 if(shell>70&&r>world.coreRadius+80)density+=(noise(world.seed^0x71af,...p,49)-.5)*9;
 return clamp(density,-64,64);
}
const quantize=n=>Math.round(clamp(n,-64,64)*16)||0;
export function volumeClimate(world,p){const q=vscale(vnorm(p),world.radius);return {moisture:noise(world.seed^0x7f21,...q,720),mineral:noise(world.seed^0x1103,...q,425),thermal:noise(world.seed^0xd005,...q,950)};}
// The first expedition exposes two coherent geological bodies in the
// existing lava-tube network. Choose them at world creation from the
// immutable cave density and seed, never from a player's current inventory
// or edits. A lens is a physical ellipsoid in planet world coordinates.
const starterBodyCache=new Map();
export function starterGeologyBodies(world){
 if(world.starterGeology)return world.starterGeology;
 const cached=starterBodyCache.get(world.seed);if(cached){world.starterGeology=cached;return cached;}
 const mouth=world.entrances?.[0]??naturalMouth(world),tunnel=mouth.tunnel;
 const ironPath=tunnel.slice(4),carbonPath=tunnel.slice(2,5);
 const locate=(path,depthTarget,material,radii)=>{
  const candidates=[];
  for(let i=0;i<path.length-1;i++){
   const a=path[i],b=path[i+1],axis=vnorm(vsub(b,a));
   for(const t of [.22,.5,.78]){
    const air=vadd(a,vscale(vsub(b,a),t)),up=vnorm(air),horizontal=vnorm(vsub(axis,vscale(up,vdot(axis,up)))),side=vnorm(cross(up,horizontal));
    if(baseVolumeDensity(world,air)>=-4)continue;
    for(const dir of [vnorm(vadd(vscale(up,-.48),side)),vnorm(vsub(vscale(up,-.48),side)),side,vscale(side,-1)]){
     // Trace from the real air volume into surrounding solid bedrock.
     // Prefer reachable side walls, preserving the initial walkable floor.
     for(let q=12;q<=145;q+=5){const x=vadd(air,vscale(dir,q));if(baseVolumeDensity(world,x)<4)continue;
      const d=volumeDepth(world,x);if(d>75&&d<390)candidates.push({score:Math.abs(d-depthTarget)+q*.32+Math.max(0,q-72)*2.5,air,contact:x,dir,horizontal});break;
     }
    }
   }
  }
  candidates.sort((a,b)=>a.score-b.score);
  const c=candidates[0];if(!c)return null;
  let axis=vnorm(vsub(c.horizontal,vscale(c.dir,vdot(c.horizontal,c.dir))));if(vlength(axis)<.5)axis=tangentAt(c.dir,[0,1,0]);
  const across=vnorm(cross(c.dir,axis)),center=vadd(c.contact,vscale(c.dir,12));
  return {material,center,contact:c.contact,air:c.air,axes:[axis,across,c.dir],radii};
 };
 const bodies=Object.freeze([locate(ironPath,250,'hematite',[92,58,36]),locate(carbonPath,165,'resonite',[76,45,33])].filter(Boolean).map(b=>Object.freeze({...b,center:Object.freeze(b.center),contact:Object.freeze(b.contact),air:Object.freeze(b.air),axes:Object.freeze(b.axes.map(Object.freeze)),radii:Object.freeze(b.radii)})));
 starterBodyCache.set(world.seed,bodies);if(starterBodyCache.size>32)starterBodyCache.delete(starterBodyCache.keys().next().value);world.starterGeology=bodies;return bodies;
}
function starterBodyMaterial(world,p){
 let basaltHost=false;for(const b of starterGeologyBodies(world)){
  const dx=p[0]-b.center[0],dy=p[1]-b.center[1],dz=p[2]-b.center[2];if(dx*dx+dy*dy+dz*dz>(b.radii[0]*1.35)**2)continue;
  const axis=(v,r)=>(dx*v[0]+dy*v[1]+dz*v[2])/r,ellipsoid=axis(b.axes[0],b.radii[0])**2+axis(b.axes[1],b.radii[1])**2+axis(b.axes[2],b.radii[2])**2;
  if(ellipsoid<.88)return b.material;
  if(ellipsoid<1.12&&ellipsoid<1+(noise(world.seed^0x5ba3,...p,36)-.5)*.24)return b.material;
  if(ellipsoid<1.68)basaltHost=true;
 }
 return basaltHost?'stone':null;
}
// A finite shallow mass of water ice in a second, cold geological district.
// Seed-only selection before mining; choose a walkable shelf away from the
// protected entrances and the landing geology. The lens follows the local
// upper rock shelf but all awarded cells still belong to the same XYZ ledger.
const waterDistrictCache=new Map();
export function volumeIceDistrict(world){
 if(world.iceDistrict)return world.iceDistrict;const cached=waterDistrictCache.get(world.seed);if(cached){world.iceDistrict=cached;return cached;}
 const start=random(world.seed^0x5c21,1,7,3)*Math.PI*2,candidates=[],mouths=world.entrances??generateVolumeEntrances(world);
 for(const distance of [960,1080,1200,1320])for(let i=0;i<16;i++){
  const angle=start+i*Math.PI/8,arc=distance/world.radius,n=[Math.cos(angle)*Math.sin(arc),Math.sin(angle)*Math.sin(arc),Math.cos(arc)],a=vnorm([-Math.sin(angle),Math.cos(angle),0]),b=vnorm(cross(n,a)),surface=vscale(n,planetSurfaceRadius(world,n));
  const nearest=mouths.reduce((d,m)=>Math.min(d,vlength(vsub(m.surface,surface))),Infinity);if(nearest<280)continue;
  let relief=0;for(const axis of [a,b])for(const sign of [-1,1]){const q=vnorm(vadd(n,vscale(axis,sign*104/world.radius)));relief=Math.max(relief,Math.abs(planetSurfaceRadius(world,q)-vlength(surface)));}
  // Prefer broad cold shelves with manageable approaches, and only then
  // shorter distance. No geometry, temperature or ore needs to be spawned.
  const score=relief*2+distance*.013+i*.025;candidates.push({score,radial:n,axes:[a,b],distance,relief,center:surface,radii:[112,84,38],depth:15});
 }
 candidates.sort((a,b)=>a.score-b.score);const best=candidates[0]??(()=>{const arc=1200/world.radius,n=[Math.sin(arc),0,Math.cos(arc)],a=[0,1,0];return {radial:n,axes:[a,vnorm(cross(n,a))],distance:1200,relief:0,center:vscale(n,planetSurfaceRadius(world,n)),radii:[112,84,38],depth:15};})();
 const result=Object.freeze({...best,minDot:Math.cos(160/world.radius),radial:Object.freeze(best.radial),center:Object.freeze(best.center),axes:Object.freeze(best.axes.map(Object.freeze)),radii:Object.freeze(best.radii)});waterDistrictCache.set(world.seed,result);if(waterDistrictCache.size>32)waterDistrictCache.delete(waterDistrictCache.keys().next().value);world.iceDistrict=result;return result;
}
function iceDistrictAt(world,p,depth){if(depth< -8||depth>61)return false;const b=volumeIceDistrict(world),length=vlength(p);if(!length||vdot(p,b.radial)/length<b.minDot)return false;
 const x=vdot(p,b.axes[0])*world.radius/(length*b.radii[0]),y=vdot(p,b.axes[1])*world.radius/(length*b.radii[1]),z=(depth-b.depth)/b.radii[2],q=x*x+y*y+z*z;
 const rough=noise(world.seed^0x6423,...p,34);return q<.42||q<.88&&rough>.17+q*.17||q<1.12&&q<1+(rough-.5)*.24&&rough>.4;
}
// The existing deep branch exposes finite old hydrothermal ore inclusions.
// This changes only material identity in real solid rock; density, mining
// history and traversal remain exactly the existing spherical world.
function industrialBodyMaterial(world,p){
 for(const body of volumeIndustrialGeologyPlan(world)){
  const delta=vsub(p,body.center);if(vdot(delta,delta)>(body.radii[0]*1.3)**2)continue;
  const q=body.axes.reduce((a,axis,i)=>a+(vdot(delta,axis)/body.radii[i])**2,0);
  if(q<.88||q<1.10&&q<1+(noise(world.seed^0x7d31,...p,36)-.5)*.24)return world.filled?.has(volumeCellKey(p))?'stone':body.material;
 }
 return null;
}
export function volumeGeology(world,p){
 const depth=volumeDepth(world,p),a=noise(world.seed^0x2aae,...p,105),b=noise(world.seed^0x93f1,...p,57);
 const north=p[2]/Math.max(1,vlength(p)),starter=north>Math.cos(680/world.radius);
 if(!starter&&iceDistrictAt(world,p,depth))return world.filled?.has(volumeCellKey(p))?'stone':'ice';
 if(depth<45){const m=a>.72?'hematite':a<.25?'cuprite':b>.79?'crystal':'ore';return starter&&(m==='hematite'||m==='cuprite')?'stone':m;}
 if(north>.90&&depth>70&&depth<360){const body=starterBodyMaterial(world,p);if(body)return body;}
 if(north>.86&&depth>260&&depth<520){const material=industrialBodyMaterial(world,p);if(material)return material;}
 if(starter&&depth<185){if(a<.29)return 'resonite';return 'stone';}
 if(depth>350&&a>.70)return depth>900?'cassiterite':'hematite';
 if(depth>550&&b<.22)return 'sulfur';
 if(a<.29)return 'resonite';
 if(b>.74)return 'cuprite';
 if(a>.62)return 'hematite';
 return 'stone';
}
export function createPlanetVolume(seed=10000,raw={}){
 const world={seed:Number(seed)>>>0,radius:VOLUME_RADIUS,coreRadius:VOLUME_CORE_RADIUS,edits:new Map(),nodeVersions:new Map(),editSequence:0,mined:new Set(),filled:new Set(),features:new Map(),editChunks:new Map(),baseNodes:new Map(),chunks:new Map(),revisions:new Map()};
 if(raw.profile===RIFT_PROFILE){world.profile=RIFT_PROFILE;world.riftFacility=createRiftFacility(world.radius,p=>planetSurfaceRadius(world,p));}
 world.entrances=generateVolumeEntrances(world);world.mouth=world.entrances[0];
 const validIndex=p=>p.length===3&&p.every(v=>Number.isSafeInteger(v)&&Math.abs(v)<Math.ceil((world.radius+220)/VOLUME_VOXEL));
 for(const [id,d,version] of Array.isArray(raw.edits)?raw.edits:[]){if(world.edits.size>=MAX_EDIT_NODES)break;const p=vec(String(id));if(validIndex(p)&&Number.isSafeInteger(d)&&d>=-1024&&d<=1024&&vlength(p.map(v=>v*VOLUME_VOXEL))>world.coreRadius+16&&!(world.riftFacility&&riftStructureProtected(world.riftFacility,p.map(v=>v*VOLUME_VOXEL)))){world.edits.set(id,d);if(Number.isSafeInteger(version)&&version>0){world.nodeVersions.set(id,version);world.editSequence=Math.max(world.editSequence,version);}}}
 for(const id of world.edits.keys())invalidateVolumeNode(world,...vec(id),new Set());
 for(const id of Array.isArray(raw.mined)?raw.mined:[]){if(world.mined.size>=MAX_EDIT_NODES)break;if(typeof id==='string'&&validIndex(vec(id)))world.mined.add(id);}
 for(const id of Array.isArray(raw.filled)?raw.filled:[]){if(world.filled.size>=MAX_EDIT_NODES)break;if(typeof id==='string'&&validIndex(vec(id)))world.filled.add(id);}
 return world;
}
export function densityNode(world,x,y,z,features=null){
 const id=key(x,y,z),edited=world.edits.get(id);if(edited!==undefined)return edited;
 const cached=world.baseNodes.get(id);if(cached!==undefined)return cached;
 const value=quantize(baseVolumeDensity(world,[x*VOLUME_VOXEL,y*VOLUME_VOXEL,z*VOLUME_VOXEL],features));
 world.baseNodes.set(id,value);if(world.baseNodes.size>MAX_BASE_NODES)world.baseNodes.delete(world.baseNodes.keys().next().value);return value;
}
function sampleVolumeDensityWith(p,node){
 const q=p.map(v=>v/VOLUME_VOXEL),a=q.map(Math.floor),f=q.map((v,i)=>v-a[i]);
 // The very same six tetrahedra as the mesh. Trilinear sampling would
 // disagree with a tetrahedron's diagonal, causing phantom wall collision.
 const order=[0,1,2].sort((i,j)=>f[j]-f[i]||i-j),v0=[...a],v1=[...a],v2=[...a],v3=a.map(v=>v+1);
 v1[order[0]]++;v2[order[0]]++;v2[order[1]]++;
 const [u,v,w]=order.map(i=>f[i]);
 return (node(v0)*(1-u)+node(v1)*(u-v)+node(v2)*(v-w)+node(v3)*w)/16;
}
export function sampleVolumeDensity(world,p){return sampleVolumeDensityWith(p,v=>densityNode(world,...v));}
// A camera ray or near-plane probe samples successive points in the same
// few lattice cells. Cache only the eight corners of the current cell and
// use exactly the same six tetrahedra, tie ordering and interpolation as
// sampleVolumeDensity. The authoritative physics/mining path is unchanged.
export function createVolumeLocalDensitySampler(world,nodeQuery=densityNode){
 let ax=Infinity,ay=Infinity,az=Infinity,loaded=0,revision=world.editSequence??0,edits=world.edits,size=edits.size;const values=new Float64Array(8);
 const node=i=>{const bit=1<<i;if(!(loaded&bit)){values[i]=nodeQuery(world,ax+(i&1),ay+((i>>1)&1),az+((i>>2)&1));loaded|=bit;}return values[i];};
 return p=>{const qx=p[0]/VOLUME_VOXEL,qy=p[1]/VOLUME_VOXEL,qz=p[2]/VOLUME_VOXEL,x=Math.floor(qx),y=Math.floor(qy),z=Math.floor(qz),fx=qx-x,fy=qy-y,fz=qz-z;
  if(x!==ax||y!==ay||z!==az||revision!==(world.editSequence??0)||edits!==world.edits||size!==world.edits.size){ax=x;ay=y;az=z;loaded=0;revision=world.editSequence??0;edits=world.edits;size=edits.size;}
  let first,second,u,v,w;
  if(fx>=fy){if(fy>=fz){first=1;second=3;u=fx;v=fy;w=fz;}else if(fx>=fz){first=1;second=5;u=fx;v=fz;w=fy;}else{first=4;second=5;u=fz;v=fx;w=fy;}}
  else{if(fx>=fz){first=2;second=3;u=fy;v=fx;w=fz;}else if(fy>=fz){first=2;second=6;u=fy;v=fz;w=fx;}else{first=4;second=6;u=fz;v=fy;w=fx;}}
  return (node(0)*(1-u)+node(first)*(u-v)+node(second)*(v-w)+node(7)*w)/16;
 };
}
// Small numeric, bounded direct-mapped lattice cache shared by a batch of
// purely visual queries. Exact keys are compared even when hashes collide.
// The same four nodes and arithmetic remain in each tetrahedron. This
// avoids allocating string keys repeatedly for neighbouring camera rays.
export function createVolumeSharedDensitySampler(world,capacity=32768){
 const size=2**Math.max(4,Math.min(18,Math.ceil(Math.log2(capacity)))),mask=size-1,tags=new Int32Array(size),values=new Float64Array(size);
 let revision=world.editSequence??0,edits=world.edits,editSize=edits.size,hits=0,misses=0;
 const query=(w,x,y,z)=>{
  // Outside the compact numeric key range retain the exact general path.
  if(x<-512||x>=512||y<-512||y>=512||z<-512||z>=512){misses++;return densityNode(w,x,y,z);}
  const key=(x+512)*1048576+(y+512)*1024+z+513,slot=(Math.imul(x,73856093)^Math.imul(y,19349663)^Math.imul(z,83492791))&mask;
  if(tags[slot]===key){hits++;return values[slot];}
  misses++;const value=densityNode(w,x,y,z);tags[slot]=key;values[slot]=value;return value;
 };
 const local=createVolumeLocalDensitySampler(world,query),sample=p=>{
  if(revision!==(world.editSequence??0)||edits!==world.edits||editSize!==world.edits.size){tags.fill(0);revision=world.editSequence??0;edits=world.edits;editSize=edits.size;}
  return local(p);
 };
 sample.metrics=()=>({hits,misses,capacity:size});
 return sample;
}
// Outside this conservative sphere every sample tetrahedron is unedited
// air (-64), including after high backfill. Natural relief is at most 116m,
// base density is air another 90m out, and a voxel diagonal adds <28m.
const guaranteedAirBounds=new WeakMap();
export function volumeGuaranteedAirRadius(world){
 const edits=world.edits,sequence=world.editSequence??0,size=edits.size,prior=guaranteedAirBounds.get(world);if(prior?.edits===edits&&prior.sequence===sequence&&prior.size===size&&prior.baseRadius===world.radius)return prior.radius;
 let radius=world.radius+240;for(const id of edits.keys()){const p=vec(id).map(v=>v*VOLUME_VOXEL);radius=Math.max(radius,vlength(p)+VOLUME_VOXEL*2);}
 guaranteedAirBounds.set(world,{edits,sequence,size,baseRadius:world.radius,radius});return radius;
}
// Returns EXACTLY the normal density; uses the analytic air bound only where
// all four underlying nodes are known to be -64. In-world samples are unchanged.
export function createVolumeClearanceSampler(world,density=sampleVolumeDensity){
 if(density!==sampleVolumeDensity||!world?.edits)return p=>density(world,p);
 const radius=volumeGuaranteedAirRadius(world),bound=radius*radius,local=createVolumeLocalDensitySampler(world);
 return p=>vdot(p,p)>bound?-64:local(p);
}

// Non-mutating prediction of the same tetrahedral density after a spherical
// excavation. Useful for preserving real machine supports; it never creates
// terrain, pays rewards or modifies the edit ledger.
export function sampleVolumeDensityAfterCut(world,p,center,radius){
 return sampleVolumeDensityWith(p,v=>{
  const old=densityNode(world,...v),at=v.map(x=>x*VOLUME_VOXEL),d=vlength(vsub(at,center))-radius;
  if(d>0||vlength(at)<world.coreRadius+32||world.edits.size>=MAX_EDIT_NODES&&!world.edits.has(key(...v)))return old;
  return Math.min(old,quantize(d));
 });
}
export function volumeChunk(world,id){
 const old=world.chunks.get(id),revision=world.revisions.get(id)??0;if(old?.revision===revision){world.chunks.delete(id);world.chunks.set(id,old);return old;}
 const origin=vec(id).map(v=>v*VOLUME_CHUNK_CELLS),size=VOLUME_CHUNK_CELLS+1,values=new Int16Array(size**3),features=featureList(world,id);let i=0,solid=0,air=0;
 for(let z=0;z<size;z++)for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  // The boundary node is always evaluated from the same world density,
  // not from a chunk-local approximation or a different feature list.
  const global=[origin[0]+x,origin[1]+y,origin[2]+z],edge=x===0||y===0||z===0||x===size-1||y===size-1||z===size-1;
  const v=densityNode(world,...global,edge?null:features);values[i++]=v;v>=0?solid++:air++;
 }
 const chunk={id,origin,values,revision,solid,air};world.chunks.set(id,chunk);
 if(world.chunks.size>MAX_DENSITY_CHUNKS)world.chunks.delete(world.chunks.keys().next().value);return chunk;
}
export function invalidateVolumeNode(world,x,y,z,dirty){
 const a=[x,y,z].map(v=>Math.floor(v/VOLUME_CHUNK_CELLS)),xs=x%VOLUME_CHUNK_CELLS===0?[a[0]-1,a[0]]:[a[0]],ys=y%VOLUME_CHUNK_CELLS===0?[a[1]-1,a[1]]:[a[1]],zs=z%VOLUME_CHUNK_CELLS===0?[a[2]-1,a[2]]:[a[2]];
 for(const k of zs)for(const j of ys)for(const i of xs){const id=key(i,j,k);if(!world.editChunks.has(id))world.editChunks.set(id,new Set());world.editChunks.get(id).add(key(x,y,z));if(dirty.has(id))continue;dirty.add(id);world.revisions.set(id,(world.revisions.get(id)??0)+1);}
}
function writeVolumeEdit(world,id,next,dirty){
 world.edits.set(id,next);world.nodeVersions.set(id,++world.editSequence);invalidateVolumeNode(world,...vec(id),dirty);
}
function rewardExcavatedCell(world,id,p,reward){
 if(world.filled.delete(id)){world.mined.add(id);reward.stone=(reward.stone??0)+1;return null;}
 if(world.mined.has(id))return null;world.mined.add(id);const material=volumeGeology(world,p);reward[material]=(reward[material]??0)+1;return material;
}
// A coarse lattice can retain positive interpolated density between already
// excavated nodes. This exact preflight prevents a drill targeting the same
// empty cut forever rather than advancing to the next physical layer.
export function canExcavateVolume(world,center,radius=16){
 const lo=center.map(v=>Math.floor((v-radius)/VOLUME_VOXEL)),hi=center.map(v=>Math.ceil((v+radius)/VOLUME_VOXEL));
 for(let z=lo[2];z<=hi[2];z++)for(let y=lo[1];y<=hi[1];y++)for(let x=lo[0];x<=hi[0];x++){
  const p=[x*VOLUME_VOXEL,y*VOLUME_VOXEL,z*VOLUME_VOXEL],d=vlength(vsub(p,center))-radius,id=key(x,y,z);
  if(d<=0&&!riftStructureProtected(world.riftFacility,p)&&vlength(p)>=world.coreRadius+32&&(world.edits.size<MAX_EDIT_NODES||world.edits.has(id))&&densityNode(world,x,y,z)>quantize(d))return true;
 }
 return false;
}
// Shared hand-excavation plan: a wider cutter underground clears a real
// connected patch instead of a tiny sliver. Surface extraction stays as it
// was. Preview and both authorities use the same center, reach and radius.
export function manualVolumeDigPlan(world,hit){
 const radius=volumeDepth(world,hit.point)>30?34:26,offset=12;
 return {center:vsub(hit.point,vscale(hit.normal,offset)),radius,faceRadius:Math.sqrt(radius*radius-offset*offset)};
}
// Conservative exact-inventory preflight. Every actually rewarded cell was
// solid before a cut, and its centre lies inside this radius; already-mined
// cells cannot pay again unless they contain deliberately filled regolith.
// This upper bound lets a finite machine reserve space before editing rock.
export function volumeExcavationRewardBound(world,center,radius){
 if(!Array.isArray(center)||center.length!==3||!center.every(Number.isFinite)||!Number.isFinite(radius)||radius<16||radius>42)return Infinity;
 const lo=center.map(v=>Math.floor((v-radius)/VOLUME_VOXEL)-1),hi=center.map(v=>Math.ceil((v+radius)/VOLUME_VOXEL)+1);let n=0;
 for(let z=lo[2];z<hi[2];z++)for(let y=lo[1];y<hi[1];y++)for(let x=lo[0];x<hi[0];x++){
  const id=key(x,y,z),p=[(x+.5)*VOLUME_VOXEL,(y+.5)*VOLUME_VOXEL,(z+.5)*VOLUME_VOXEL];
  if(vlength(vsub(p,center))<=radius&&(!world.mined.has(id)||world.filled.has(id))&&sampleVolumeDensity(world,p)>0)n++;
 }
 return n;
}
export function excavateVolume(world,center,radius=26,{player=null,reach=VOLUME_DIG_REACH}={}){
 if(!Array.isArray(center)||center.length!==3||!center.every(Number.isFinite)||!Number.isFinite(radius)||radius<16||radius>42)return {error:'invalid',reward:{},dirty:[]};
 if(player&&vlength(vsub(center,player))>reach)return {error:'out-of-range',reward:{},dirty:[]};
 if(world.riftFacility&&riftStructureProtected(world.riftFacility,center))return {error:'structural-rock',reward:{},dirty:[]};
 if(vlength(center)-radius<world.coreRadius+32||volumeTemperature(world,center)>VOLUME_MAX_DIG_HEAT)return {error:'core-heat',reward:{},dirty:[]};
 const lo=center.map(v=>Math.floor((v-radius)/VOLUME_VOXEL)-1),hi=center.map(v=>Math.ceil((v+radius)/VOLUME_VOXEL)+1),before=[];
 for(let z=lo[2];z<hi[2];z++)for(let y=lo[1];y<hi[1];y++)for(let x=lo[0];x<hi[0];x++){
  const p=[(x+.5)*VOLUME_VOXEL,(y+.5)*VOLUME_VOXEL,(z+.5)*VOLUME_VOXEL];if(vlength(vsub(p,center))<=radius&&sampleVolumeDensity(world,p)>0)before.push({id:key(x,y,z),p});
 }
 const dirty=new Set();let changed=0;
 for(let z=lo[2];z<=hi[2];z++)for(let y=lo[1];y<=hi[1];y++)for(let x=lo[0];x<=hi[0];x++){
  const p=[x*VOLUME_VOXEL,y*VOLUME_VOXEL,z*VOLUME_VOXEL],d=vlength(vsub(p,center))-radius;
  if(d>0||vlength(p)<world.coreRadius+32||(world.riftFacility&&riftStructureProtected(world.riftFacility,p)))continue;
  const old=densityNode(world,x,y,z),next=Math.min(old,quantize(d));
  if(next>=old||world.edits.size>=MAX_EDIT_NODES&&!world.edits.has(key(x,y,z)))continue;
  writeVolumeEdit(world,key(x,y,z),next,dirty);changed++;
 }
 const reward={},samples=[];for(const {id,p} of before)if(sampleVolumeDensity(world,p)<=0){const material=rewardExcavatedCell(world,id,p,reward);if(material)samples.push({material,point:p});}
 return {error:changed?null:'empty',reward,samples,dirty:[...dirty],changed};
}
// Cut-only surface grading. A capped radial plane removes high rock from
// the central pad and feathers the rim; never fills caves or edits beds below
// the pad. Existing monotonic density replication and mined-cell accounting
// are retained exactly.
export function gradeVolumeSurface(world,center,targetRadius,radius=48){
 if(!Array.isArray(center)||center.length!==3||!center.every(Number.isFinite)||!Number.isFinite(targetRadius)||radius<32||radius>64||volumeDepth(world,center)>28||targetRadius<world.radius-140||targetRadius>world.radius+160)return {error:'invalid',reward:{},dirty:[]};
 if(riftStructureProtected(world.riftFacility,center))return {error:'structural-rock',reward:{},dirty:[]};
 const up=vnorm(center),base=vlength(center),lo=center.map(v=>Math.floor((v-radius-32)/VOLUME_VOXEL)),hi=center.map(v=>Math.ceil((v+radius+32)/VOLUME_VOXEL)),before=[],dirty=new Set();let changed=0;
 const patch=p=>{const r=vlength(p),along=vdot(vsub(p,center),up),off=vsub(vsub(p,center),vscale(up,along)),d=vlength(off);return {r,d};};
 for(let z=lo[2];z<hi[2];z++)for(let y=lo[1];y<hi[1];y++)for(let x=lo[0];x<hi[0];x++){
  const p=[(x+.5)*VOLUME_VOXEL,(y+.5)*VOLUME_VOXEL,(z+.5)*VOLUME_VOXEL],{r,d}=patch(p);
  if(d<radius&&r>=targetRadius-8&&r<=base+28&&sampleVolumeDensity(world,p)>0)before.push({id:key(x,y,z),p});
 }
 for(let z=lo[2];z<=hi[2];z++)for(let y=lo[1];y<=hi[1];y++)for(let x=lo[0];x<=hi[0];x++){
  const p=[x*VOLUME_VOXEL,y*VOLUME_VOXEL,z*VOLUME_VOXEL],{r,d}=patch(p);
  if(d>radius||r<targetRadius-20||r>base+40||r<world.coreRadius+32||riftStructureProtected(world.riftFacility,p))continue;
  const blend=smooth((d-radius*.68)/(radius*.32)),original=planetSurfaceRadius(world,p),plane=targetRadius+Math.max(0,original-targetRadius+12)*blend,old=densityNode(world,x,y,z),next=Math.min(old,quantize(plane-r)),id=key(x,y,z);
  if(next>=old||world.edits.size>=MAX_EDIT_NODES&&!world.edits.has(id))continue;
  writeVolumeEdit(world,id,next,dirty);changed++;
 }
 const reward={};for(const {id,p} of before)if(sampleVolumeDensity(world,p)<=0)rewardExcavatedCell(world,id,p,reward);
 return {error:changed?null:'already-level',reward,dirty:[...dirty],changed};
}
// A held, gravity-aligned brush cuts and fills a shallow surface band toward
// one fixed reference radius. All candidate edits are prepared before
// mutation; storage expenditure and physical changes are atomic.
// The first solid radial surface, including a player-cut open pit. Search
// from actual atmosphere, not from an arbitrary shallow nominal-depth band.
// A roof always wins over a hidden chamber; this never selects a cave floor
// through intact ground. The bound also limits work per brush pulse.
export const VOLUME_BRUSH_MAX_DEPTH=150;
export function volumeBrushSurfaceRadius(world,point){
 const n=vnorm(point),r=planetSurfaceRadius(world,n);let high=r+75,previous=sampleVolumeDensity(world,vscale(n,high));
 // A paid mound may rise above the old fixed 75m search origin. Find air
 // above the actual reachable elevation without scanning the whole planet.
 const ceiling=Math.max(high,world.radius+192);while(previous>=0&&high<ceiling){high=Math.min(ceiling,high+24);previous=sampleVolumeDensity(world,vscale(n,high));}if(previous>=0)return null;let low=high-4;
 for(;low>=r-VOLUME_BRUSH_MAX_DEPTH;high=low,low-=4){const d=sampleVolumeDensity(world,vscale(n,low));if(d>=0&&previous<0){let a=low,b=high;for(let i=0;i<9;i++){const m=(a+b)*.5;if(sampleVolumeDensity(world,vscale(n,m))>=0)a=m;else b=m;}return (a+b)*.5;}previous=d;}
 return null;
}
export function volumeSurfaceBrushActor(world,position){
 const depth=volumeDepth(world,position);if(depth<30)return true;if(depth>VOLUME_BRUSH_MAX_DEPTH)return false;
 const surface=volumeBrushSurfaceRadius(world,position);return surface!==null&&surface-vlength(position)<8;
}
export function volumeSurfaceBrushTarget(world,point){
 const d=volumeDepth(world,point);if(d>VOLUME_BRUSH_MAX_DEPTH)return false;
 const surface=volumeBrushSurfaceRadius(world,point);return surface!==null&&Math.abs(surface-vlength(point))<24;
}
// Every tetrahedron shares the cube diagonal. At the exact cell centre
// the two intermediate barycentric weights are zero, so only opposite
// lattice corners contribute. Cache their integer densities once before
// testing the finite soil-budget candidates; untouched centres cannot change.
function brushCellCenter(world,x,y,z,changes){
 const lowKey=key(x,y,z),highKey=key(x+1,y+1,z+1);
 if(!changes.has(lowKey)&&!changes.has(highKey))return null;
 const low=densityNode(world,x,y,z),high=densityNode(world,x+1,y+1,z+1);
 return {lowKey,highKey,low,high,old:(low+high)/32};
}
const brushCellAfter=(c,candidate)=>((candidate.get(c.lowKey)?.next??c.low)+(candidate.get(c.highKey)?.next??c.high))/32;
export function terraformVolumeSurface(world,center,targetRadius,radius=36,stone=0,{canEdit=()=>true,regolith=false,restore=false}={}){
 const empty=error=>({error,reward:{},dirty:[],changed:0,spent:0,fillBlocked:false});
 if(!Array.isArray(center)||center.length!==3||!center.every(Number.isFinite)||!Number.isFinite(targetRadius)||!Number.isFinite(stone)||radius<24||radius>72||volumeDepth(world,center)>VOLUME_BRUSH_MAX_DEPTH||targetRadius<world.radius-140||targetRadius>world.radius+160)return empty('invalid');
 if(riftStructureProtected(world.riftFacility,center))return empty('structural-rock');
 const up=vnorm(center),base=vlength(center);if(Math.abs(targetRadius-base)>VOLUME_BRUSH_MAX_DEPTH)return empty('height-range');
 const extent=radius+48,lo=center.map(v=>Math.floor((v-extent)/VOLUME_VOXEL)),hi=center.map(v=>Math.ceil((v+extent)/VOLUME_VOXEL)),changes=new Map(),cells=[];
 const patch=p=>{const off=vsub(p,center),along=vdot(off,up);return {r:vlength(p),d:vlength(vsub(off,vscale(up,along)))};};
 // Only alter the natural shallow surface skin and at most 18 units of
 // vertical progress per pulse. Do not fill separate enclosed cavities.
 const localGround=new Map();function ground(p){const n=vnorm(p),k=n.map(v=>Math.round(v*world.radius/8)).join(':');if(localGround.has(k))return localGround.get(k);
  const value=volumeBrushSurfaceRadius(world,n);localGround.set(k,value);return value;
 }
 for(let z=lo[2];z<=hi[2];z++)for(let y=lo[1];y<=hi[1];y++)for(let x=lo[0];x<=hi[0];x++){
  const p=[x*VOLUME_VOXEL,y*VOLUME_VOXEL,z*VOLUME_VOXEL],{r,d}=patch(p);if(d>=radius||r<base-70||r>base+70||!canEdit(p)||riftStructureProtected(world.riftFacility,p))continue;const surface=ground(p);if(surface===null||r<surface-22||r>surface+34)continue;
  const t=1-smooth((d-radius*.68)/(radius*.32)),target=restore?planetSurfaceRadius(world,p):targetRadius,height=surface+clamp(target-surface,restore?0:-18,18)*t,old=densityNode(world,x,y,z),desired=quantize(height-r),id=key(x,y,z);
  // Avoid changing deep positive density or disconnected air. Only nodes
  // near the current surface/target crossing need to move.
  const next=height>=surface?Math.max(old,desired):Math.min(old,desired);if(next===old||Math.abs(height-surface)<.5||world.edits.size+changes.size>=MAX_EDIT_NODES&&!world.edits.has(id))continue;
  changes.set(id,{old,next});
 }
 if(!changes.size)return empty('already-level');
 for(let z=lo[2]-1;z<=hi[2];z++)for(let y=lo[1]-1;y<=hi[1];y++)for(let x=lo[0]-1;x<=hi[0];x++){
  const p=[(x+.5)*VOLUME_VOXEL,(y+.5)*VOLUME_VOXEL,(z+.5)*VOLUME_VOXEL],{r,d}=patch(p);if(d>radius+16||r<base-85||r>base+85)continue;
  const c=brushCellCenter(world,x,y,z,changes);if(c)cells.push({p,id:key(x,y,z),...c});
 }
 function transitions(candidate){let filled=[],cut=[];for(const c of cells){const next=brushCellAfter(c,candidate);if(c.old<=0&&next>0)filled.push(c);else if(c.old>0&&next<=0)cut.push(c);}return {filled,cut};}
 let selected=changes,{filled,cut}=transitions(selected),paidCutStone=cut.filter(c=>world.filled.has(c.id)||!world.mined.has(c.id)&&(regolith||volumeGeology(world,c.p)==='stone')).length;
 const adding=[...selected.values()].some(e=>e.next>e.old);let spent=adding?Math.max(1,filled.length):0,fillBlocked=false;
 const stock=Math.max(0,Math.floor(stone));
 if(spent>stock+paidCutStone){
  fillBlocked=true;const cutting=new Map([...changes].filter(([,v])=>v.next<v.old));
  // A soil shortage reduces the fill increment, not the entire stroke.
  // Compute actual signed-density transitions before charging material.
  selected=cutting;({filled,cut}=transitions(selected));spent=0;
  if(regolith){let lo=0,hi=1;for(let i=0;i<6;i++){const t=(lo+hi)*.5,candidate=new Map(cutting);
   for(const [id,e] of changes)if(e.next>e.old){const next=Math.round(e.old+(e.next-e.old)*t);if(next>e.old)candidate.set(id,{old:e.old,next});}
   const trial=transitions(candidate),cost=candidate.size>cutting.size?Math.max(1,trial.filled.length):0,soil=trial.cut.filter(c=>world.filled.has(c.id)||!world.mined.has(c.id)).length;
   if(cost<=stock+soil){lo=t;selected=candidate;filled=trial.filled;cut=trial.cut;spent=cost;}else hi=t;
  }}
  if(!selected.size)return {...empty('soil-needed'),fillBlocked:true};
 }
 const dirty=new Set(),reward={};for(const [id,value] of selected)writeVolumeEdit(world,id,value.next,dirty);
 for(const c of cut){if(regolith){if(world.filled.delete(c.id)||!world.mined.has(c.id)){world.mined.add(c.id);reward.stone=(reward.stone??0)+1;}}else rewardExcavatedCell(world,c.id,c.p,reward);}for(const c of filled){world.mined.add(c.id);world.filled.add(c.id);}
 return {error:null,reward,dirty:[...dirty],changed:selected.size,spent,fillBlocked,filled:filled.length,cut:cut.length};
}
// Paid local backfill for a cave floor. Unlike surface grading it only adds
// regolith, and every new solid cell is marked as placed material. A patch
// raises existing nearby floor by a small step; it cannot create a hanging
// bridge, erase a mineral vein, or turn the roof into an artificial floor.
export function backfillVolumeCave(world,center,radius,stone=0,{canEdit=()=>true}={}){
 const fail=error=>({error,reward:{},dirty:[],changed:0,spent:0});
 if(!Array.isArray(center)||center.length!==3||!center.every(Number.isFinite)||![24,36,48].includes(radius)||volumeDepth(world,center)<30||!Number.isFinite(stone))return fail('invalid');
 if(volumeTemperature(world,center)>VOLUME_MAX_DIG_HEAT||vlength(center)-48<world.coreRadius+32)return fail('core-heat');
 if(riftStructureProtected(world.riftFacility,center))return fail('structural-rock');
 if(stone<1)return fail('soil-needed');
 const base=vlength(center),up=vnorm(center),extent=radius+32,lo=center.map(v=>Math.floor((v-extent)/VOLUME_VOXEL)),hi=center.map(v=>Math.ceil((v+extent)/VOLUME_VOXEL)),changes=new Map(),groundCache=new Map();
 const patch=p=>{const off=vsub(p,center),along=vdot(off,up);return {r:vlength(p),d:vlength(vsub(off,vscale(up,along)))};};
 function localFloor(p){const n=vnorm(p),k=n.map(v=>Math.round(v*world.radius/8)).join(':');if(groundCache.has(k))return groundCache.get(k);let high=base+24,previous=sampleVolumeDensity(world,vscale(n,high));
  for(let low=high-4;low>=base-40;high=low,low-=4){const d=sampleVolumeDensity(world,vscale(n,low));if(previous<0&&d>=0){let a=low,b=high;for(let i=0;i<8;i++){const mid=(a+b)*.5;if(sampleVolumeDensity(world,vscale(n,mid))>=0)a=mid;else b=mid;}const ground=(a+b)*.5;groundCache.set(k,ground);return ground;}previous=d;}
  groundCache.set(k,null);return null;
 }
 for(let z=lo[2];z<=hi[2];z++)for(let y=lo[1];y<=hi[1];y++)for(let x=lo[0];x<=hi[0];x++){
  const p=[x*VOLUME_VOXEL,y*VOLUME_VOXEL,z*VOLUME_VOXEL],{r,d}=patch(p);if(d>=radius||r<base-50||r>base+30||!canEdit(p)||riftStructureProtected(world.riftFacility,p))continue;
  const floor=localFloor(p);if(floor===null||r<floor-12||r>floor+24)continue;
  const height=floor+12*(1-smooth((d-radius*.50)/(radius*.50))),old=densityNode(world,x,y,z),desired=quantize(Math.min(height-r,radius-d,r-(floor-16))),next=Math.max(old,desired),id=key(x,y,z);
  if(next>old&&(world.edits.size+changes.size<MAX_EDIT_NODES||world.edits.has(id)))changes.set(id,{old,next});
 }
 if(!changes.size)return fail('already-level');
 const filled=[];for(let z=lo[2]-1;z<=hi[2];z++)for(let y=lo[1]-1;y<=hi[1];y++)for(let x=lo[0]-1;x<=hi[0];x++){
  const p=[(x+.5)*VOLUME_VOXEL,(y+.5)*VOLUME_VOXEL,(z+.5)*VOLUME_VOXEL],{r,d}=patch(p);if(d>radius+16||r<base-65||r>base+48)continue;
  const c=brushCellCenter(world,x,y,z,changes);if(c&&c.old<=0&&brushCellAfter(c,changes)>0)filled.push(key(x,y,z));
 }
 const spent=Math.max(1,filled.length);if(spent>Math.floor(stone))return fail('soil-needed');
 const dirty=new Set();for(const [id,e] of changes)writeVolumeEdit(world,id,e.next,dirty);for(const id of filled){world.mined.add(id);world.filled.add(id);}
 return {error:null,reward:{},dirty:[...dirty],changed:changes.size,spent,filled:filled.length,cut:0};
}
const versionedEdit=(world,id)=>world.nodeVersions.has(id)?[id,world.edits.get(id),world.nodeVersions.get(id)]:[id,world.edits.get(id)];
export function serializePlanetVolume(world){return {version:1,seed:world.seed,radius:world.radius,...(world.profile?{profile:world.profile}:{}),edits:[...world.edits.keys()].map(id=>versionedEdit(world,id)),mined:[...world.mined],filled:[...world.filled]};}

// The server sends only edited nodes belonging to a peer's actual nearby
// chunks. Immutable base geology is regenerated locally from the seed.
export function volumeChunkEdits(world,id){return [...(world.editChunks.get(id)??[])].map(k=>versionedEdit(world,k));}
export function applyVolumeEdits(world,entries,changedNodes=null){
 const dirty=new Set();
 for(const [id,d,version] of entries??[]){
  const p=vec(String(id));if(p.length!==3||!p.every(Number.isSafeInteger)||!Number.isSafeInteger(d)||d< -1024||d>1024||vlength(p.map(v=>v*VOLUME_VOXEL))<world.coreRadius+32||p.some(v=>Math.abs(v)>Math.ceil((world.radius+220)/VOLUME_VOXEL))||riftStructureProtected(world.riftFacility,p.map(v=>v*VOLUME_VOXEL)))continue;
  const old=world.edits.get(id),last=world.nodeVersions.get(id)??0,sequenced=Number.isSafeInteger(version)&&version>0;
  if(sequenced){if(version<=last)continue;world.nodeVersions.set(id,version);world.editSequence=Math.max(world.editSequence,version);}
  else if(last>0||old!==undefined&&old<=d)continue;
  if(old===d)continue;world.edits.set(id,d);changedNodes?.push(p);invalidateVolumeNode(world,...p,dirty);
 }
 return [...dirty];
}
export function volumeNearbyChunks(position,radius=1){
 const a=vec(volumeChunkKey(position)),out=[];
 for(let z=-radius;z<=radius;z++)for(let y=-radius;y<=radius;y++)for(let x=-radius;x<=radius;x++)out.push(key(a[0]+x,a[1]+y,a[2]+z));
 return out;
}

// The deterministic base requires no network data, but surface edits do.
 // Stream a bounded set of distant edited surface chunks before they enter
 // the collision neighbourhood, so the proxy cannot restore old terrain.
// Surface geometry is immutable for a given seed; the density edits change
// the chunk revision, not this procedural reference plane. Reuse these exact
// radial coordinates for streaming and visual selection of edited chunks.
const editedSurfaceCache=new WeakMap();
export function volumeEditedSurfaceCell(world,id){
 let cache=editedSurfaceCache.get(world);if(!cache||cache.seed!==world.seed||cache.radius!==world.radius){cache={seed:world.seed,radius:world.radius,cells:new Map()};editedSurfaceCache.set(world,cache);}
 let cell=cache.cells.get(id);if(cell)return cell;
 const center=vec(id).map(v=>(v+.5)*VOLUME_CHUNK);let depth=null,detail=null;
 // Far and deep edits need only their centre. Compute geology lazily once
 // a chunk enters the actual surface selection radius.
 const surfaceDetail=()=>{if(!detail){const normal=vnorm(center),surface=planetSurfaceRadius(world,normal);detail={normal,surface,point:vscale(normal,surface)};}return detail;};
 cell={center,get depth(){return depth??=volumeDepth(world,center);},get normal(){return surfaceDetail().normal;},get surface(){return surfaceDetail().surface;},get point(){return surfaceDetail().point;}};cache.cells.set(id,cell);return cell;
}
export function volumeStreamingChunks(world,position,cache={}){
 const local=volumeNearbyChunks(position),center=vec(volumeChunkKey(position)).map(v=>(v+.5)*VOLUME_CHUNK),nearSurface=Math.abs(volumeDepth(world,position))<180,signature=volumeChunkKey(position)+':'+world.editSequence+':'+world.editChunks.size+':'+Number(nearSurface);
 if(cache.signature!==signature){
  const extra=[];
  if(nearSurface){
   for(const id of world.editChunks.keys()){
    const cell=volumeEditedSurfaceCell(world,id),d=vlength(vsub(cell.center,center));
    if(d>1650||Math.abs(cell.depth)>VOLUME_CHUNK*.85)continue;
    extra.push({id,d});
   }
   extra.sort((a,b)=>a.d-b.d||a.id.localeCompare(b.id));
  }
  cache.signature=signature;cache.extra=extra.slice(0,48).map(x=>x.id);
 }
 return [...new Set([...local,...(cache.extra??[])])];
}
// Physical habitats (not level IDs). A chamber's canonical regional address
// keeps its fauna and discoveries stable if the player leaves or digs into it.
export function volumeHabitats(world,position,range=620){
 const a=position.map(v=>Math.floor(v/REGION)),out=[],n=Math.ceil(range/REGION)+1;
 for(let z=a[2]-n;z<=a[2]+n;z++)for(let y=a[1]-n;y<=a[1]+n;y++)for(let x=a[0]-n;x<=a[0]+n;x++){
  const h=featureNode(world,x,y,z);if(!h||vlength(vsub(h.center,position))>range||sampleVolumeDensity(world,h.center)>-16)continue;
  // Do not seed an inaccessible animal inside the protected starter passage.
  if(world.entrances.some(m=>m.tunnel.some(p=>vlength(vsub(p,h.center))<105)||(m.branches??[]).some(b=>b.path.some(p=>vlength(vsub(p,h.center))<105))))continue;
  out.push({id:'cave:'+key(x,y,z),center:h.center,radius:h.radius,hash:h.h,depth:volumeDepth(world,h.center)});
 }
 for(const m of world.entrances)for(const branch of m.branches??[]){const c=branch.chamber;if(vlength(vsub(c.center,position))<=range&&sampleVolumeDensity(world,c.center)<-16)out.push({id:m.id+':branch:'+branch.id,center:c.center,radius:c.rh*.78,branch:branch.id,hash:hash(world.seed^0x7d11,Math.floor(c.center[0]),Math.floor(c.center[1]),Math.floor(c.center[2])),depth:volumeDepth(world,c.center)});}
 return out;
}
