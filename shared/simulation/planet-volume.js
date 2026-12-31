// Canonical compact planet for the actual Ashfall migration. All material,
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
export function naturalMouth(world){
 const n=vnorm([.072,.048,1]),surface=vscale(n,planetSurfaceRadius(world,n)),tangent=vnorm(vsub([1,0,0],vscale(n,n[0])));
 const point=(arc,depth)=>{const a=arc/world.radius,direction=vadd(vscale(n,Math.cos(a)),vscale(tangent,Math.sin(a)));return vscale(direction,planetSurfaceRadius(world,direction)-depth);};
 // The entrance is an ordinary sloped passage in the same rock, not a
 // vertical shaft: every section is deliberately traversable both ways.
 const tunnel=[point(0,-28),point(72,0),point(175,42),point(290,85),point(410,132),point(535,181),point(660,225)];
 const last=tunnel.at(-1),chamber=vadd(last,vscale(vnorm(last),45));
 return {radial:n,surface,approach:point(-75,0),tunnel,chamber};
}
function segmentDistanceSquared(p,a,b){
 const d=vsub(b,a),v=vsub(p,a),l=vdot(d,d),t=l?clamp(vdot(v,d)/l,0,1):0;return vdot(vsub(v,vscale(d,t)),vsub(v,vscale(d,t)));
}
function featureNode(world,x,y,z){
 const h=hash(world.seed^0x50c11,x,y,z),center=[x*REGION+REGION*(.24+.52*random(world.seed^11,x,y,z)),y*REGION+REGION*(.24+.52*random(world.seed^23,x,y,z)),z*REGION+REGION*(.24+.52*random(world.seed^37,x,y,z))],r=vlength(center);
 if(r>world.radius-100||r<world.coreRadius+120)return null;
 return {center,radius:42+(h%57),h};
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
 const mouth=world.mouth;
 for(let i=1;i<mouth.tunnel.length;i++){const a=mouth.tunnel[i-1],b=mouth.tunnel[i],r=43;if(relevant(a,b,r))features.push({a,b,r,mouth:true});}
 const last=mouth.chamber,r=88;if(relevant(last,last,r))features.push({a:last,b:last,r,mouth:true});
 world.features.set(chunk,features);if(world.features.size>MAX_FEATURE_CACHE)world.features.delete(world.features.keys().next().value);return features;
}
export function baseVolumeDensity(world,p,features=null){
 const r=vlength(p);if(r<world.coreRadius)return 64;
 const shell=planetSurfaceRadius(world,p)-r;if(shell<-90)return -64;
 let density=shell;
 // Only one named geological entrance is guaranteed. Other cavities become
 // exposed naturally when erosion or the player opens the actual rock.
 const list=features??featureList(world,volumeChunkKey(p));
 // Protect the terrain underneath the starter ramp from unrelated random
 // cavities. The chamber itself joins the network at a normal floor level.
 // Excavation edits still apply afterwards and can open new connections.
 let protection=0;
 if(list.some(f=>f.mouth)){
  const path=world.mouth.tunnel;
  let d=Infinity;
  for(let i=1;i<path.length;i++)d=Math.min(d,segmentDistanceSquared(p,path[i-1],path[i]));
  d=Math.min(d,segmentDistanceSquared(p,world.mouth.chamber,world.mouth.chamber));
  protection=1-smooth((Math.sqrt(d)-125)/55);
 }
 for(const f of list){
  // cheap finite bounding test before exact point-to-segment distance
  if(p.some((v,i)=>v<Math.min(f.a[i],f.b[i])-f.r-64||v>Math.max(f.a[i],f.b[i])+f.r+64))continue;
  const cave=Math.sqrt(segmentDistanceSquared(p,f.a,f.b))-f.r;
  density=Math.min(density,f.mouth?cave:cave+(64-cave)*protection);
 }
 // Mineral-weathered chamber walls have coherent roughness, not a voxel
 // checkerboard. Keep boundary values world-locked across chunk seams.
 if(shell>70&&r>world.coreRadius+80)density+=(noise(world.seed^0x71af,...p,49)-.5)*9;
 return clamp(density,-64,64);
}
const quantize=n=>Math.round(clamp(n,-64,64)*16)||0;
export function volumeClimate(world,p){const q=vscale(vnorm(p),world.radius);return {moisture:noise(world.seed^0x7f21,...q,720),mineral:noise(world.seed^0x1103,...q,425),thermal:noise(world.seed^0xd005,...q,950)};}
export function volumeGeology(world,p){
 const depth=volumeDepth(world,p),a=noise(world.seed^0x2aae,...p,105),b=noise(world.seed^0x93f1,...p,57);
 if(depth<45)return a>.72?'hematite':a<.25?'cuprite':b>.79?'crystal':'ore';
 if(depth>350&&a>.70)return depth>900?'cassiterite':'hematite';
 if(depth>550&&b<.22)return 'sulfur';
 if(a<.29)return 'resonite';
 if(b>.74)return 'cuprite';
 if(a>.62)return 'hematite';
 return 'stone';
}
export function createPlanetVolume(seed=10000,raw={}){
 const world={seed:Number(seed)>>>0,radius:VOLUME_RADIUS,coreRadius:VOLUME_CORE_RADIUS,edits:new Map(),mined:new Set(),features:new Map(),editChunks:new Map(),baseNodes:new Map(),chunks:new Map(),revisions:new Map()};
 world.mouth=naturalMouth(world);
 const validIndex=p=>p.length===3&&p.every(v=>Number.isSafeInteger(v)&&Math.abs(v)<Math.ceil((world.radius+220)/VOLUME_VOXEL));
 for(const [id,d] of Array.isArray(raw.edits)?raw.edits:[]){if(world.edits.size>=MAX_EDIT_NODES)break;const p=vec(String(id));if(validIndex(p)&&Number.isSafeInteger(d)&&d>=-1024&&d<=1024&&vlength(p.map(v=>v*VOLUME_VOXEL))>world.coreRadius+16)world.edits.set(id,d);}
 for(const id of world.edits.keys())invalidateVolumeNode(world,...vec(id),new Set());
 for(const id of Array.isArray(raw.mined)?raw.mined:[]){if(world.mined.size>=MAX_EDIT_NODES)break;if(typeof id==='string'&&validIndex(vec(id)))world.mined.add(id);}
 return world;
}
export function densityNode(world,x,y,z,features=null){
 const id=key(x,y,z),edited=world.edits.get(id);if(edited!==undefined)return edited;
 const cached=world.baseNodes.get(id);if(cached!==undefined)return cached;
 const value=quantize(baseVolumeDensity(world,[x*VOLUME_VOXEL,y*VOLUME_VOXEL,z*VOLUME_VOXEL],features));
 world.baseNodes.set(id,value);if(world.baseNodes.size>MAX_BASE_NODES)world.baseNodes.delete(world.baseNodes.keys().next().value);return value;
}
export function sampleVolumeDensity(world,p){
 const q=p.map(v=>v/VOLUME_VOXEL),a=q.map(Math.floor),f=q.map((v,i)=>v-a[i]);
 // The very same six tetrahedra as the mesh. Trilinear sampling would
 // disagree with a tetrahedron's diagonal, causing phantom wall collision.
 const order=[0,1,2].sort((i,j)=>f[j]-f[i]||i-j),v0=[...a],v1=[...a],v2=[...a],v3=a.map(v=>v+1);
 v1[order[0]]++;v2[order[0]]++;v2[order[1]]++;
 const [u,v,w]=order.map(i=>f[i]);
 return (densityNode(world,...v0)*(1-u)+densityNode(world,...v1)*(u-v)+densityNode(world,...v2)*(v-w)+densityNode(world,...v3)*w)/16;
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
export function excavateVolume(world,center,radius=26,{player=null,reach=VOLUME_DIG_REACH}={}){
 if(!Array.isArray(center)||center.length!==3||!center.every(Number.isFinite)||!Number.isFinite(radius)||radius<16||radius>42)return {error:'invalid',reward:{},dirty:[]};
 if(player&&vlength(vsub(center,player))>reach)return {error:'out-of-range',reward:{},dirty:[]};
 if(vlength(center)-radius<world.coreRadius+32||volumeTemperature(world,center)>VOLUME_MAX_DIG_HEAT)return {error:'core-heat',reward:{},dirty:[]};
 const lo=center.map(v=>Math.floor((v-radius)/VOLUME_VOXEL)-1),hi=center.map(v=>Math.ceil((v+radius)/VOLUME_VOXEL)+1),before=[];
 for(let z=lo[2];z<hi[2];z++)for(let y=lo[1];y<hi[1];y++)for(let x=lo[0];x<hi[0];x++){
  const p=[(x+.5)*VOLUME_VOXEL,(y+.5)*VOLUME_VOXEL,(z+.5)*VOLUME_VOXEL];if(vlength(vsub(p,center))<=radius&&sampleVolumeDensity(world,p)>0)before.push({id:key(x,y,z),p});
 }
 const dirty=new Set();let changed=0;
 for(let z=lo[2];z<=hi[2];z++)for(let y=lo[1];y<=hi[1];y++)for(let x=lo[0];x<=hi[0];x++){
  const p=[x*VOLUME_VOXEL,y*VOLUME_VOXEL,z*VOLUME_VOXEL],d=vlength(vsub(p,center))-radius;
  if(d>0||vlength(p)<world.coreRadius+32)continue;
  const old=densityNode(world,x,y,z),next=Math.min(old,quantize(d));
  if(next>=old||world.edits.size>=MAX_EDIT_NODES&&!world.edits.has(key(x,y,z)))continue;
  world.edits.set(key(x,y,z),next);changed++;invalidateVolumeNode(world,x,y,z,dirty);
 }
 const reward={};for(const {id,p} of before)if(!world.mined.has(id)&&sampleVolumeDensity(world,p)<=0){world.mined.add(id);const material=volumeGeology(world,p);reward[material]=(reward[material]??0)+1;}
 return {error:changed?null:'empty',reward,dirty:[...dirty],changed};
}
export function serializePlanetVolume(world){return {version:1,seed:world.seed,radius:world.radius,edits:[...world.edits],mined:[...world.mined]};}

// The server sends only edited nodes belonging to a peer's actual nearby
// chunks. Immutable base geology is regenerated locally from the seed.
export function volumeChunkEdits(world,id){return [...(world.editChunks.get(id)??[])].map(k=>[k,world.edits.get(k)]);}
export function applyVolumeEdits(world,entries){
 const dirty=new Set();
 for(const [id,d] of entries??[]){
  const p=vec(String(id));if(p.length!==3||!p.every(Number.isSafeInteger)||!Number.isSafeInteger(d)||d< -1024||d>1024||vlength(p.map(v=>v*VOLUME_VOXEL))<world.coreRadius+32||p.some(v=>Math.abs(v)>Math.ceil((world.radius+220)/VOLUME_VOXEL)))continue;
  const old=world.edits.get(id);if(old!==undefined&&old<=d)continue;
  world.edits.set(id,d);invalidateVolumeNode(world,...p,dirty);
 }
 return [...dirty];
}
export function volumeNearbyChunks(position,radius=1){
 const a=vec(volumeChunkKey(position)),out=[];
 for(let z=-radius;z<=radius;z++)for(let y=-radius;y<=radius;y++)for(let x=-radius;x<=radius;x++)out.push(key(a[0]+x,a[1]+y,a[2]+z));
 return out;
}

// Physical habitats (not level IDs). A chamber's canonical regional address
// keeps its fauna and discoveries stable if the player leaves or digs into it.
export function volumeHabitats(world,position,range=620){
 const a=position.map(v=>Math.floor(v/REGION)),out=[],n=Math.ceil(range/REGION)+1;
 for(let z=a[2]-n;z<=a[2]+n;z++)for(let y=a[1]-n;y<=a[1]+n;y++)for(let x=a[0]-n;x<=a[0]+n;x++){
  const h=featureNode(world,x,y,z);if(!h||vlength(vsub(h.center,position))>range||sampleVolumeDensity(world,h.center)>-16)continue;
  // Do not seed an inaccessible animal inside the protected starter passage.
  if(world.mouth.tunnel.some(p=>vlength(vsub(p,h.center))<105))continue;
  out.push({id:'cave:'+key(x,y,z),center:h.center,radius:h.radius,hash:h.h,depth:volumeDepth(world,h.center)});
 }
 return out;
}
