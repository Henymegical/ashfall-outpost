import {PLANET_RADIUS,PLANET_FACE_SIZE,PLANET_FACES,chartRadial,canonicalChart,chartCell,cellKey,stablePlanetHash,sphericalRelief,tangentFrame,walkSphere,planetDistance} from './planet-sphere.js';
import {createTerrain,terrainHeight,withTerrain} from './terrain.js';
import {MATERIALS} from './materials.js';
export const SPHERE_CELL=64,SPHERE_VERSION=1,SPHERE_MINE_RANGE=82,SPHERE_BEACON_RANGE=80,SPHERE_MAX_BEACONS=128;
export const SPHERE_BASE=Object.freeze(chartRadial('px',1120,1010));
const SPHERE_MATERIALS=['hematite','cuprite','crystal'],MAX_CELL=PLANET_FACE_SIZE/SPHERE_CELL;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const finiteVec=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)&&Math.hypot(...v)>.01;
const validAddress=a=>a&&PLANET_FACES.some(f=>f.id===a.face)&&Number.isSafeInteger(a.i)&&a.i>=0&&a.i<MAX_CELL&&Number.isSafeInteger(a.j)&&a.j>=0&&a.j<MAX_CELL;
export function parseSphereCell(id){if(typeof id!=='string')return null;const p=id.split(':'),a={face:p[0],i:Number(p[1]),j:Number(p[2])};return p.length===3&&validAddress(a)&&cellKey(a)===id?a:null;}
export function sphereCellCenter(a){return chartRadial(a.face,(a.i+.5)*SPHERE_CELL,(a.j+.5)*SPHERE_CELL);}
export function planetCellMaterial(a,seed){
 if(!validAddress(a))return null;const hash=stablePlanetHash(a,seed);
 return hash%31===0?{resource:SPHERE_MATERIALS[(hash>>>5)%3],reserve:3+((hash>>>16)%4)}:null;
}
export function sphereTerrainHeight(world,n){
 const h=sphericalRelief(n,world.seed),c=canonicalChart(n);
 if(c.face!=='px')return h;
 const t=clamp(Math.min(c.x,c.y,PLANET_FACE_SIZE-c.x,PLANET_FACE_SIZE-c.y)/560,0,1);
 return h+(withTerrain(world.terrain,()=>terrainHeight(c.x,c.y))-h)*t*t*(3-2*t);
}
export function createSphericalWorld(seed=10000,raw={}){
 seed=Number(seed)>>>0;const reserves=Object.create(null),beacons=new Map();
 for(const [id,n] of Object.entries(raw?.reserves??{})){const a=parseSphereCell(id),m=planetCellMaterial(a,seed);if(m&&Number.isSafeInteger(n)&&n>=0&&n<m.reserve)reserves[id]=n;}
 for(const p of Array.isArray(raw?.beacons)?raw.beacons:[]){
  const a=parseSphereCell(p?.id),n=a&&sphereCellCenter(a);if(!a||beacons.size>=SPHERE_MAX_BEACONS||planetDistance(n,SPHERE_BASE)<SPHERE_BEACON_RANGE||[...beacons.values()].some(b=>planetDistance(n,b.radial)<SPHERE_BEACON_RANGE))continue;
  beacons.set(p.id,{id:p.id,radial:n,owner:typeof p.owner==='string'?p.owner.slice(0,64):''});
 }
 return {seed,terrain:createTerrain(seed),reserves,beacons,players:new Map()};
}
export const sphereReserve=(world,id)=>{
 const a=parseSphereCell(id),m=planetCellMaterial(a,world.seed);return m?(world.reserves[id]??m.reserve):0;
};
export function createSphericalPlayer(id,raw={}){
 const bag=Object.fromEntries(SPHERE_MATERIALS.map(k=>[k,clamp(Math.floor(Number(raw?.bag?.[k])||0),0,1000000)]));
 let frame;try{frame=tangentFrame(finiteVec(raw?.up)?raw.up:SPHERE_BASE,finiteVec(raw?.forward)?raw.forward:null);}catch{frame=tangentFrame(SPHERE_BASE);}
 return {id:String(id).slice(0,64),frame,bag,travel:Math.max(0,Number.isFinite(raw?.travel)?raw.travel:0),moving:false,quick:false};
}
export function addSphericalPlayer(world,id,raw){const p=createSphericalPlayer(id,raw);world.players.set(id,p);return p;}
export function stepSphericalPlayer(world,p,input,dt,{survey=true}={}){
 const x=clamp(Number(input?.x)||0,-1,1),y=clamp(Number(input?.y)||0,-1,1),yaw=Number.isFinite(input?.yaw)?input.yaw% (2*Math.PI):0,l=Math.hypot(x,y);
 p.moving=l>0;p.quick=Boolean(survey&&input?.quick);
 if(!l)return 0;
 const c=Math.cos(yaw),s=Math.sin(yaw),right=(x*c-y*s)/l,forward=(x*s+y*c)/l;
 let d=(p.quick?5100:190)*clamp(Number(dt)||0,0,p.quick?120:50)/1000;
 if(!p.quick&&d>0){const next=walkSphere(p.frame,right*d,forward*d),grade=(sphereTerrainHeight(world,next.up)-sphereTerrainHeight(world,p.frame.up))/d;d*=grade>=0?1-Math.min(.29,grade*.75):1+Math.min(.11,-grade*.28);}
 p.frame=walkSphere(p.frame,right*d,forward*d);p.travel+=d;return d;
}
export function mineSphericalCell(world,p,id){
 const a=parseSphereCell(id),m=planetCellMaterial(a,world.seed);if(!m)return {error:'no-target'};
 if(planetDistance(p.frame.up,sphereCellCenter(a))>SPHERE_MINE_RANGE)return {error:'out-of-range'};
 const reserve=sphereReserve(world,id);if(reserve<=0)return {error:'depleted'};
 world.reserves[id]=reserve-1;p.bag[m.resource]=(p.bag[m.resource]??0)+1;
 return {error:null,resource:m.resource,reserve:reserve-1};
}
export function buildSphericalBeacon(world,p){
 const a=chartCell(p.frame.up,SPHERE_CELL),id=cellKey(a),radial=sphereCellCenter(a);
 if(world.beacons.size>=SPHERE_MAX_BEACONS||planetDistance(radial,SPHERE_BASE)<SPHERE_BEACON_RANGE||[...world.beacons.values()].some(b=>planetDistance(radial,b.radial)<SPHERE_BEACON_RANGE))return {error:'occupied'};
 if(SPHERE_MATERIALS.reduce((n,k)=>n+p.bag[k],0)<2)return {error:'materials'};
 let left=2;for(const k of SPHERE_MATERIALS){const take=Math.min(left,p.bag[k]);p.bag[k]-=take;left-=take;}
 world.beacons.set(id,{id,radial,owner:p.id});return {error:null,id};
}
export const sphereBagCount=p=>SPHERE_MATERIALS.reduce((n,k)=>n+(p.bag[k]??0),0);
export const describeSphereBag=p=>SPHERE_MATERIALS.filter(k=>p.bag[k]>0).map(k=>(MATERIALS[k]?.short??k)+' '+p.bag[k]).join(' · ');
export const serializeSphericalPlayer=p=>({up:[...p.frame.up],forward:[...p.frame.forward],travel:p.travel,bag:{...p.bag}});
export const serializeSphericalWorld=world=>({version:SPHERE_VERSION,seed:world.seed,reserves:{...world.reserves},beacons:[...world.beacons.values()].map(({id,owner})=>({id,owner}))});
