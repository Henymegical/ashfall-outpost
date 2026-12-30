import {frontierTint} from './frontier-art.js';
import {project as projectMaterial} from './projection.js';
import { activeTerrain,TERRAIN_STEP, terrainHeight } from '../shared/simulation/terrain.js';
const rgb=(r,g,b)=>(Math.max(0,Math.min(255,Math.round(r)))<<16)|(Math.max(0,Math.min(255,Math.round(g)))<<8)|Math.max(0,Math.min(255,Math.round(b)));
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const mix=(a,b,t)=>a+(b-a)*t;
const hash=(x,y)=>(Math.imul(x+173,1597334677)^Math.imul(y+271,3812015801))>>>0;
function noise(x,y){
  const i=Math.floor(x),j=Math.floor(y);
  let u=x-i,v=y-j;u=u*u*(3-2*u);v=v*v*(3-2*v);
  const a=hash(i,j)/4294967295,b=hash(i+1,j)/4294967295;
  const c=hash(i,j+1)/4294967295,d=hash(i+1,j+1)/4294967295;
  return mix(mix(a,b,u),mix(c,d,u),v)-.5;
}
// A low, broad directional light is evaluated on actual world elevations.
// The bounded lattice caches only horizon shade and interpolates it, never
// snaps the physical terrain or material itself to squares.
const horizonCaches=new WeakMap(),HORIZON_STEP=64,HORIZON_LIMIT=32768;
export function terrainHorizonShade(sample,x,y){
 const z=sample(x,y);let occluded=0;
 for(const d of [72,144,240])occluded=Math.max(occluded,sample(x-d*.75,y-d*.66)-z-d*.065);
 return clamp(occluded*.61,0,13);
}
function horizonShade(x,y){
 if(activeTerrain.seed===null)return 0;
 let cache=horizonCaches.get(activeTerrain);if(!cache){cache=new Map();horizonCaches.set(activeTerrain,cache);}
 const u=x/HORIZON_STEP,v=y/HORIZON_STEP,i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j;
 const at=(i,j)=>{
  const k=i+':'+j;if(cache.has(k))return cache.get(k);
  const shade=terrainHorizonShade(terrainHeight,i*HORIZON_STEP,j*HORIZON_STEP);cache.set(k,shade);
  if(cache.size>HORIZON_LIMIT)cache.delete(cache.keys().next().value);return shade;
 };
 return mix(mix(at(i,j),at(i+1,j),a),mix(at(i,j+1),at(i+1,j+1),a),b);
}
function materialAt(x,y){
  const z=terrainHeight(x,y);
  const hx=(terrainHeight(x+40,y)-terrainHeight(x-40,y))/80;
  const hy=(terrainHeight(x,y+40)-terrainHeight(x,y-40))/80;
  const slope=Math.hypot(hx,hy),rock=clamp(slope/.46,0,1);
  // One palette for the entire world: broad coherent color variations are
  // integrated into the material, never painted as unrelated flat patches.
  // Broad directional light plus a local concavity/crest term. The latter
  // restores small pits without reintroducing a discontinuous contour.
  const east=terrainHeight(x+64,y),west=terrainHeight(x-64,y),south=terrainHeight(x,y+64),north=terrainHeight(x,y-64),around=(east+west+south+north)*.25;
  const curvature=clamp((z-around)*.88,-10,10);
  // Blend near and broader derivatives to make crests and concavities readable
  // even without turning the camera. Quantize gently on sloping terrain; the
  // broken mineral texture masks the small bands rather than drawing a grid.
  const broadX=(east-west)/128,broadY=(south-north)/128;
  const shade=clamp(-(hx*.68+broadX*.32)*55-(hy*.68+broadY*.32)*48,-25,23)+curvature;
  const dither=noise(x/29+13,y/29-7)*1.7;
  const quantized=Math.round((shade+dither)/2.5)*2.5-dither;
  const horizon=horizonShade(x,y),lighting=mix(shade,quantized,clamp(slope/.15,0,1)*.62)-horizon;
  const high=Math.max(0,z),low=Math.max(0,-z);
  const flat=[54+high*.36-low*.33,45+high*.29-low*.23,64+high*.16-low*.20];
  const blend=clamp((z+34)/68,0,1),t=blend*blend*(3-2*blend);
  const shale=[mix(47,64,t)+high*.07,mix(45,53,t)+high*.07,mix(57,66,t)+high*.05];
  const variation=noise(x/170,y/170)*6+noise(x/69+22,y/69-13)*3;
  const offset=(activeTerrain.seed??0)%997;
  const moisture=clamp(.5+noise((x+offset)/380,y/295)*1.6-z/180,0,1);
  const mineral=clamp(.34+noise(x/240,(y-offset)/290)+z/160,0,1);
  const patina=[mineral*10-moisture*8-horizon*.10,moisture*11+mineral*2,moisture*6-mineral*5+horizon*.08];
  const biome=frontierTint(activeTerrain,x,y);
  return {slope,channels:flat.map((channel,i)=>mix(channel,shale[i],rock*.42)+lighting+variation+(activeTerrain.seed===null?0:patina[i])+biome[i])};
}
export function terrainMaterialColor(x,y,offset=0){
  return rgb(...materialAt(x,y).channels.map(v=>v+offset));
}
function material(a,b,c){
  const x=(a.x+b.x+c.x)/3,y=(a.y+b.y+c.y)/3,local=materialAt(x,y);
  return {slope:local.slope,color:rgb(...local.channels)};
}
function stratum(g,triangle,level,seed){
  const cut=[];
  for(let i=0;i<3;i++){
    const a=triangle[i],b=triangle[(i+1)%3];
    if((a.z<level)===(b.z<level))continue;
    const t=(level-a.z)/(b.z-a.z);
    cut.push({x:mix(a.p.x,b.p.x,t),y:mix(a.p.y,b.p.y,t),wx:mix(a.x,b.x,t),wy:mix(a.y,b.y,t)});
  }
  if(cut.length!==2)return;
  const [a,b]=cut,d=Math.hypot(b.x-a.x,b.y-a.y);
  if(d<5)return;
  const r=((Math.imul(seed+Math.round(level*31),1664525)>>>16)&255)/255;
  if(r<.28)return;
  const u=.08+r*.32,v=Math.min(.94,u+.22+.33*(1-r));
  const p={x:mix(a.x,b.x,u),y:mix(a.y,b.y,u)};
  const q={x:mix(a.x,b.x,v),y:mix(a.y,b.y,v)};
  const mid={x:(p.x+q.x)/2,y:(p.y+q.y)/2+Math.sin(level*2.7+a.x*.11)*1.5};
  const tone=terrainMaterialColor((a.wx+b.wx)/2,(a.wy+b.wy)/2,-19);
  const span=Math.max(...triangle.map(a=>a.z))-Math.min(...triangle.map(a=>a.z)),strong=clamp((span-3)/5,0,1);
  // A fragmented lip and its short pixel shadow reveal the direction of
  // a steeper formation without drawing a regular topographic grid.
  if(strong>.05)g.lineStyle(3.2,tone,.24*strong).strokePoints([p,mid,q],false);
  g.lineStyle(1.6,tone,.46+.12*strong).strokePoints([p,mid,q],false);
  if(r>.55)g.lineStyle(1.6,terrainMaterialColor(a.wx,a.wy,16),.32).lineBetween(mid.x,mid.y-1,q.x,q.y-1);
}
function scree(g,t,slope,seed){
  if(slope<.16)return;
  let n=seed>>>0;
  const rand=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);
  for(let i=0;i<2;i++){
    let u=rand(),v=rand();if(u+v>1){u=1-u;v=1-v;}
    const wx=t[0].x+(t[1].x-t[0].x)*u+(t[2].x-t[0].x)*v;
    const wy=t[0].y+(t[1].y-t[0].y)*u+(t[2].y-t[0].y)*v;
    const p=projectMaterial(wx,wy),w=2+rand()*4;
    g.fillStyle(terrainMaterialColor(wx,wy,-12),.55).fillPoints([{x:p.x-w,y:p.y},{x:p.x-w*.25,y:p.y-2},{x:p.x+w*.8,y:p.y-1},{x:p.x+w,y:p.y+1}],true);
    if(i===0)g.lineStyle(1.6,terrainMaterialColor(wx,wy,13),.37).lineBetween(p.x-w*.25,p.y-2,p.x+w*.8,p.y-1);
  }
}
function details(g,width,height,x0=0,y0=0){
  let n=38271^(activeTerrain.seed??0)^Math.imul(x0,713)^Math.imul(y0,311);
  const density=width*height/(2240*1920);
  const rand=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);
  // Wind-combed ripples follow the local strata. Split the crest into
  // short flecks so the bands dissolve towards open construction pads.
  for(let i=0;i<Math.round(330*density);i++){
    const x=x0+65+rand()*(width-130),y=y0+65+rand()*(height-130);
    const slope=noise(x/390,y/420)*1.6;
    const warm=terrainHeight(x,y)>12;
    const hue=warm?0xb58a76:0x86afa0;
    for(let j=0;j<2+rand()*3;j++){
      const length=9+rand()*34,offset=rand()*11;
      for(let k=0;k<length;k+=3+rand()*3){
        if(rand()<.3)continue;
        const u=x+k+offset,v=y+j*5+k*slope+Math.sin(k/16)*3;
        const p=projectMaterial(u,v),q=projectMaterial(u+3,v+slope*3);
        g.lineStyle(1.6,terrainMaterialColor(x,y,-14),.52).lineBetween(p.x,p.y+1.6,q.x,q.y+1.6);
        g.lineStyle(1.6,hue,.095).lineBetween(p.x,p.y,q.x,q.y);
      }
    }
  }
  // Low lichen and split mineral flakes cluster on broken ground.
  for(let i=0;i<Math.round(500*density);i++){
    const x=x0+36+rand()*(width-72),y=y0+36+rand()*(height-72);
    const tone=terrainHeight(x,y)<10&&rand()<.52?0x729688:0x966677;
    for(let j=0;j<9;j++){
      const p=projectMaterial(x+(rand()-.5)*53,y+(rand()-.5)*32);
      const h=2+rand()*5,w=1+rand()*3;
      g.fillStyle(0x211c29,.62).fillEllipse(p.x+1,p.y,3*w,3);
      g.fillStyle(tone,.53).fillPoints([{x:p.x-w,y:p.y},{x:p.x+w*.36,y:p.y-h},{x:p.x+w,y:p.y-1}],true);
      g.fillStyle(0xdac0a0,.25).fillRect(p.x,p.y-h,1.6,1.6);
    }
  }
  // Mineral grains inherit the local shade.
  for(let i=0;i<Math.round(6200*density);i++){
    const x=x0+8+rand()*(width-16),y=y0+8+rand()*(height-16),tone=(i%3?5:-9)+rand()*3;
    const p=projectMaterial(x,y);
    g.fillStyle(terrainMaterialColor(x,y,tone),.57).fillRect(p.x,p.y,1.6+rand()*1.8,1.6);
    if(i%5===0){
      const q=projectMaterial(x+2+rand()*4,y+2);
      g.fillStyle(terrainMaterialColor(x,y,-7),.45).fillRect(q.x,q.y,1.6,1.6);
    }
  }
  // Tiny scoria fragments with local lighting and contact shadows.
  for(let i=0;i<Math.round(330*density);i++){
    const x=x0+12+rand()*(width-24),y=y0+12+rand()*(height-24),p=projectMaterial(x,y);
    const w=2+rand()*4,h=1+rand()*2.5;
    g.fillStyle(terrainMaterialColor(x,y,-13),.55).fillPoints([{x:p.x-w,y:p.y+1},{x:p.x-w*.4,y:p.y-h},{x:p.x+w*.6,y:p.y-h},{x:p.x+w,y:p.y+1},{x:p.x+w*.1,y:p.y+h*.75}],true);
    g.fillStyle(terrainMaterialColor(x,y,+10),.60).fillPoints([{x:p.x-w*.65,y:p.y},{x:p.x-w*.4,y:p.y-h},{x:p.x+w*.6,y:p.y-h},{x:p.x+w*.35,y:p.y}],true);
  }
  // Broken miniature fissures follow projected terrain rather than forming
  // large flat patches. They are subtle in both shade and scale.
  for(let i=0;i<Math.round(130*density);i++){
    const x=x0+30+rand()*(width-60),y=y0+30+rand()*(height-60),angle=rand()*Math.PI*2;
    const len=6+rand()*13,dx=Math.cos(angle)*len,dy=Math.sin(angle)*len;
    const p=projectMaterial(x,y),q=projectMaterial(x+dx*.5+2,y+dy*.5-2),r=projectMaterial(x+dx,y+dy);
    g.lineStyle(1.6,terrainMaterialColor(x,y,-11),.40).strokePoints([p,q,r],false);
    g.lineStyle(1.6,terrainMaterialColor(x,y,+10),.24).lineBetween(q.x,q.y-1,r.x,r.y-1);
  }
}
// Bake attributes in the original flat material plane. Heights affect
// colour/strata, never the UV location; the render mesh applies relief once.
export function paintSurfaceRelief(g,width,height,x0=0,y0=0,margin=0){
  const node=(x,y)=>({x,y,z:terrainHeight(x,y),p:projectMaterial(x,y)});
  const triangles=[];
  const xMin=Math.max(0,x0-margin),yMin=Math.max(0,y0-margin);
  const xMax=Math.min(activeTerrain.width,x0+width+margin),yMax=Math.min(activeTerrain.height,y0+height+margin);
  for(let y=yMin;y<yMax;y+=TERRAIN_STEP)for(let x=xMin;x<xMax;x+=TERRAIN_STEP){
    const x2=Math.min(xMax,x+TERRAIN_STEP),y2=Math.min(yMax,y+TERRAIN_STEP);
    const a=node(x,y),b=node(x2,y),c=node(x2,y2),d=node(x,y2);
    for(const t of [[a,b,c],[a,c,d]]){
      const seed=x*17+y*71,m=material(...t);
      // Subdivide sloping faces for a finer material gradient without
      // changing the original planar mesh or the building-grid geometry.
      if(m.slope>.025||Math.max(...t.map(v=>v.z))-Math.min(...t.map(v=>v.z))>.2){
        const [u,v,w]=t,uv=node((u.x+v.x)/2,(u.y+v.y)/2),
          vw=node((v.x+w.x)/2,(v.y+w.y)/2),wu=node((w.x+u.x)/2,(w.y+u.y)/2);
        for(const sub of [[u,uv,wu],[uv,v,vw],[wu,vw,w],[uv,vw,wu]]){
          g.fillStyle(material(...sub).color).fillPoints(sub.map(v=>v.p),true);
        }
      }else g.fillStyle(m.color).fillPoints(t.map(v=>v.p),true);
      triangles.push({t,seed,slope:m.slope});
    }
  }
  for(const {t,seed,slope} of triangles){
    const lo=Math.min(...t.map(v=>v.z)),hi=Math.max(...t.map(v=>v.z));
    if(hi-lo>2){
      for(let z=Math.ceil((lo+.01)/13)*13;z<hi-.01;z+=13)stratum(g,t,z,seed);
      scree(g,t,slope,seed);
    }
  }
  details(g,width,height,x0,y0);
}
