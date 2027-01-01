// Authored geometry of the first Rift water-service facility. It is not a
// second scene or a painted dungeon: a single radial density field supplies
// the passages, floors, roofs and structural barrier for the basin survey.
// This profile is explicitly isolated to the development fixture until the
// campaign has a real second-world transport and authority model.
import {compileFloodBasin,createBasinSystem,basinVolumeAt,sampleFloodColumns,floodHeight,floodDepth,serializeBasinSystem,advanceBasinSystem,setBasinPump} from './volume-hydrology.js';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),mix=(a,b,t)=>a+(b-a)*clamp(t,0,1);
export const RIFT_PROFILE='rift-prototype';
export const RIFT_WADE_DEPTH=9;
export const RIFT_PUMP_KW=24;
export function riftPoint(radius,x,y,h){const d=[x/radius,y/radius,1],n=Math.hypot(...d);return d.map(v=>v/n*(radius+h));}
export function riftCoordinates(radius,p){if(p[2]<=radius*.65)return null;return {x:p[0]*radius/p[2],y:p[1]*radius/p[2],h:Math.hypot(...p)-radius};}
const rect=(x0,x1,y0,y1,floor,roof)=>({x0,x1,y0,y1,floor,roof});
const plane=(x0,x1,y0,y1,floor,height=64)=>rect(x0,x1,y0,y1,floor,(x,y)=>floor(x,y)+height);
const at=(field,x,y)=>typeof field==='function'?field(x,y):field;
const distance=(q,r)=>Math.max(r.x0-q.x,q.x-r.x1,r.y0-q.y,q.y-r.y1,at(r.floor,q.x,q.y)-q.h,q.h-at(r.roof,q.x,q.y));
export function createRiftFacility(radius,surfaceAt){
 // The entrance lips start on actual local terrain; no surface teleport.
 const point=(x,y,h)=>riftPoint(radius,x,y,h),aSurface=surfaceAt(point(-200,0,0))-radius-2,bSurface=surfaceAt(point(-1090,0,0))-radius-2;
 // A room must be enclosed on every seed, not accidentally open to
 // atmosphere because a generated surface valley cuts its roof.
 let low=Infinity;for(let x=-850;x<=-400;x+=24)for(let y=-96;y<=224;y+=24)low=Math.min(low,surfaceAt(point(x,y,0))-radius);
 const offset=Math.min(0,Math.floor(low)-12),z=h=>h+offset;
 const archiveFloor=x=>mix(z(-164),z(-132),(x+552)/68),galleryFloor=x=>mix(z(-138),z(-172),(x+790)/60);
 const aEntry=x=>mix(z(-132),aSurface,(x+430)/230),bEntry=x=>mix(bSurface,z(-138),(x+1090)/260);
 const aUpper=(_,y)=>mix(z(-132),z(-84),(y-88)/72),bUpper=(_,y)=>mix(z(-138),z(-84),(y-88)/72);
 const rooms=[rect(-600,-420,-88,88,archiveFloor,z(-56)),rect(-840,-660,-88,88,galleryFloor,z(-64)),
  plane(-445,-190,-38,38,aEntry),plane(-1100,-820,-38,38,bEntry),
  plane(-482,-420,72,172,aUpper),plane(-840,-778,72,172,bUpper),plane(-850,-410,148,210,()=>z(-84),68)];
 const definition={radius,rooms,offset,bounds:{x0:-1184,x1:-128,y0:-160,y1:272,lo:z(-228),hi:180},point};
 definition.basinSurveys={archive:{x0:-608,x1:-192,y0:-96,y1:160},gallery:{x0:-1112,x1:-652,y0:-96,y1:160}};
 // A panel at the dry upper end of the entry, and two test routes whose
 // floors are themselves part of the room geometry, not scripted triggers.
 definition.pumpPanel=point(-365,24,aEntry(-365)+9);definition.archiveEntry=point(-200,0,aEntry(-200)+3);definition.galleryEntry=point(-1090,0,bEntry(-1090)+3);
 const vec=(a,b)=>a.map((v,i)=>v-b[i]),norm=v=>v.map(x=>x/Math.hypot(...v));
 const entrance=(id,x,direction,floor)=>{const surface=point(x,0,floor(x)+2),next=point(x+direction*32,0,floor(x+direction*32)+6),radial=norm(surface),raw=vec(next,surface),dot=raw.reduce((n,v,i)=>n+v*radial[i],0),forward=norm(raw.map((v,i)=>v-dot*radial[i]));return {id,surface,tunnel:[surface,next],entry:{forward,lengthScale:.66,depthScale:1}};};
 definition.entrances=[entrance('rift:archive',-200,-1,aEntry),entrance('rift:gallery',-1090,1,bEntry)];
 // Visible pipe centerline is a separate, gravity-aligned authored
 // utility following the two chambers and their real upper connection.
 definition.pipePath=[point(-550,-56,z(-153)),point(-550,65,z(-106)),point(-452,65,z(-106)),point(-452,150,z(-67)),point(-812,172,z(-67)),point(-812,85,z(-111)),point(-812,55,z(-143))];
 definition.routes=[{id:'archive-shelf',basin:'archive',x:-460,y:0,floor:archiveFloor(-460)},{id:'gallery-shelf',basin:'gallery',x:-812,y:0,floor:galleryFloor(-812)}];
 return definition;
}
export function riftFacilityDensity(f,p,shell){if(!f)return null;const q=riftCoordinates(f.radius,p),b=f.bounds;if(!q||q.x<b.x0||q.x>b.x1||q.y<b.y0||q.y>b.y1||q.h<b.lo||q.h>b.hi)return null;
 // A reserved solid bedrock envelope prevents unrelated random cave tubes
 // perforating the facility walls. Within it the room/ramp void is exact.
 // Outside it, the surrounding spherical geology remains unchanged.
 return Math.min(shell,...f.rooms.map(r=>distance(q,r)));
}
export function riftStructureProtected(f,p){if(!f)return false;const q=riftCoordinates(f.radius,p),b=f.bounds;return Boolean(q&&q.x>=b.x0-16&&q.x<=b.x1+16&&q.y>=b.y0-16&&q.y<=b.y1+16&&q.h>=b.lo-16&&q.h<=b.hi+16);}
// Integrate only columns which belong to real sealed air and can contain
// liquid beneath the upper passage. The exact same samples are used for
// surface rendering and wet-ground lookup. Pass density from the shared
// tetrahedral lattice, not the analytic approximation used to author rooms.
export function surveyRiftBasins(f,density){
 const z=h=>h+f.offset,cap=z(-90),basins=[],columns=new Map();for(const [id,b] of Object.entries(f.basinSurveys)){
  const sampled=sampleFloodColumns({...b,pointAt:f.point,density,cellSize:8,minHeight:z(-215),maxHeight:z(24),probeHeight:cap,verticalStep:4});
  const cols=sampled.filter(c=>c.floor<cap-.01).map(c=>({...c,roof:Math.min(c.roof,cap)}));if(cols.length<100)throw Error('Rift basin survey is incomplete: '+id);columns.set(id,cols);
  const compiled=compileFloodBasin({id,columns:cols});const initial=basinVolumeAt(compiled,id==='archive'?z(-115):z(-169));basins.push({id,columns:cols,initialVolume:initial});
 }
 const archive=compileFloodBasin(basins[0]),gallery=compileFloodBasin(basins[1]),rate=(basins[0].initialVolume-basinVolumeAt(archive,z(-148)))/50;
 if(!(rate>0&&gallery.capacity-basins[1].initialVolume>rate*35))throw Error('Rift drainage has no physical capacity');
 const definition={basins,pumps:[{id:'archive-drain',from:'archive',to:'gallery',intake:z(-154),outlet:z(-145),maxLift:42,rate,enabled:false}]};
 return {definition,columns,rate,cap};
}
export function createRiftHydrology(f,density,raw={}){const survey=surveyRiftBasins(f,density),system=createBasinSystem(survey.definition,raw?.basins);const lookup=new Map();for(const [id,cols] of survey.columns)for(const c of cols)lookup.set(`${id}:${Math.round(c.x/8)}:${Math.round(c.y/8)}`,c);
 // The survey columns use different x origins; direct rectangle indexing is
 // constant time and retains the actual floor found in the collision field.
 const grids=new Map();for(const [id,cols] of survey.columns){const b=f.basinSurveys[id],cells=new Map(cols.map(c=>[`${Math.floor((c.x-b.x0)/8)}:${Math.floor((c.y-b.y0)/8)}`,c]));grids.set(id,{...b,cells});}
 return {facility:f,survey,system,grids,energyKJ:clamp(Number.isFinite(raw?.energyKJ)?raw.energyKJ:2400,0,2400)};
}
export const serializeRiftHydrology=h=>h?{basins:serializeBasinSystem(h.system),energyKJ:h.energyKJ}:null;
export function stepRiftHydrology(h,dt){
 if(!h||!Number.isFinite(dt)||dt<=0)return;
 const s=h.system;
 for(let left=dt;left>1e-8;){
  const step=Math.min(left,100),requested=s.switches.get('archive-drain');
  const poweredMs=requested?Math.min(step,h.energyKJ/RIFT_PUMP_KW*1000):0;
  if(poweredMs>1e-8){
   advanceBasinSystem(s,poweredMs,{powered:()=>true});
   if(s.status.get('archive-drain')==='flowing')h.energyKJ=Math.max(0,h.energyKJ-RIFT_PUMP_KW*poweredMs/1000);
  }
  if(step-poweredMs>1e-8)advanceBasinSystem(s,step-poweredMs,{powered:()=>false});
  left-=step;
 }
}
export function commandRiftPump(h,position,enabled,visible=()=>true){
 if(!h||!Array.isArray(position)||position.length!==3||!position.every(Number.isFinite)||typeof enabled!=='boolean')return 'invalid';
 const panel=h.facility.pumpPanel;
 if(Math.hypot(...position.map((v,i)=>v-panel[i]))>48)return 'out-of-range';
 if(!visible(position,panel))return 'blocked';
 return setBasinPump(h.system,'archive-drain',enabled)?null:'invalid';
}
export function riftWaterAt(h,p){if(!h)return null;const q=riftCoordinates(h.facility.radius,p);if(!q)return null;for(const [id,b] of h.grids){if(q.x<b.x0||q.x>=b.x1||q.y<b.y0||q.y>=b.y1)continue;const c=b.cells.get(`${Math.floor((q.x-b.x0)/8)}:${Math.floor((q.y-b.y0)/8)}`);if(!c||q.h<c.floor-6||q.h>c.roof+3)continue;const level=floodHeight(h.system,id);if(level<=c.floor)return null;return {basin:id,level,floor:c.floor,depth:Math.max(0,level-q.h),submerged:q.h<level};}return null;}
export function riftRouteStatus(h){return h.facility.routes.map(r=>({...r,depth:floodDepth(h.system,r.basin,r.floor),unsafe:floodDepth(h.system,r.basin,r.floor)>RIFT_WADE_DEPTH}));}

export function projectRiftHydrology(h){return h?{profile:RIFT_PROFILE,levels:Object.fromEntries([...h.system.basins.keys()].map(id=>[id,Math.round(floodHeight(h.system,id)*100)/100])),energyKJ:Math.round(h.energyKJ),enabled:h.system.switches.get('archive-drain'),status:h.system.status.get('archive-drain')??'off',routes:riftRouteStatus(h).map(r=>({id:r.id,basin:r.basin,depth:Math.round(r.depth*100)/100,unsafe:r.unsafe}))}:null;}
