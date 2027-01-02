// Authored geometry of the first Rift water-service facility. It is not a
// second scene or a painted dungeon: a single radial density field supplies
// the passages, floors, roofs and structural barrier for the basin survey.
// The independent Rift campaign world uses this compact authored facility;
// it remains a technical chapter rather than a complete second planet.
import {compileFloodBasin,createBasinSystem,basinVolumeAt,sampleFloodColumns,floodHeight,floodDepth,serializeBasinSystem,advanceBasinSystem,setBasinPump} from './volume-hydrology.js';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),mix=(a,b,t)=>a+(b-a)*clamp(t,0,1);
export const RIFT_PROFILE='rift-prototype';
export const RIFT_WADE_DEPTH=9;
export const RIFT_PUMP_KW=24;
export const RIFT_RESERVE_KJ=2400,RIFT_SERVICE_CELL_KJ=600;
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
 // The second entry has extra headroom so a high generated surface cannot
 // strand the explorer on the roof of a steep falling ramp. Water is still
 // integrated only below the physical basin's chosen service-passage cap.
 const rooms=[rect(-600,-420,-88,88,archiveFloor,z(-56)),rect(-840,-660,-88,88,galleryFloor,z(-64)),
  plane(-445,-190,-38,38,aEntry),plane(-1100,-820,-38,38,bEntry,96),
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
 // Survey stations are real accessible points in the existing facility. The
 // gallery reader sits above both basins on the physical service bridge.
 definition.surveyStations={archive:point(-460,0,archiveFloor(-460)+10),gallery:point(-812,172,z(-84)+10),panel:definition.pumpPanel,'gallery-lower':point(-704,0,galleryFloor(-704)+10)};
 definition.lowerRoute={id:'gallery-lower',basin:'gallery',x:-704,y:0,floor:galleryFloor(-704)};
 definition.surveyWaypoints={archiveRamp:point(-450,120,aUpper(-450,120)+4),archiveRampBottom:point(-450,85,z(-132)+4),bridge:point(-450,172,z(-84)+4),galleryBridge:point(-812,172,z(-84)+4),galleryRamp:point(-812,120,bUpper(-812,120)+4)};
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
  const sampled=sampleFloodColumns({...b,pointAt:f.point,density,cellSize:8,minHeight:z(-215),maxHeight:z(24),probeHeight:cap,verticalStep:4,roofAtProbe:true});
  const cols=sampled.filter(c=>c.floor<cap-.01).map(c=>({...c,roof:Math.min(c.roof,cap)}));if(cols.length<100)throw Error('Rift basin survey is incomplete: '+id);columns.set(id,cols);
  const compiled=compileFloodBasin({id,columns:cols});const initial=basinVolumeAt(compiled,id==='archive'?z(-115):z(-169));basins.push({id,columns:cols,initialVolume:initial});
 }
 const archive=compileFloodBasin(basins[0]),gallery=compileFloodBasin(basins[1]),rate=(basins[0].initialVolume-basinVolumeAt(archive,z(-148)))/50;
 if(!(rate>0&&gallery.capacity-basins[1].initialVolume>rate*35))throw Error('Rift drainage has no physical capacity');
 const definition={basins,pumps:[{id:'archive-drain',from:'archive',to:'gallery',intake:z(-154),outlet:z(-145),maxLift:42,rate,enabled:false},{id:'gallery-drain',from:'gallery',to:'archive',intake:z(-182),outlet:z(-145),maxLift:70,rate,enabled:false}]};
 return {definition,columns,rate,cap};
}
export function createRiftHydrology(f,density,raw={}){const survey=surveyRiftBasins(f,density),system=createBasinSystem(survey.definition,raw?.basins);const lookup=new Map();for(const [id,cols] of survey.columns)for(const c of cols)lookup.set(`${id}:${Math.round(c.x/8)}:${Math.round(c.y/8)}`,c);
 // The survey columns use different x origins; direct rectangle indexing is
 // constant time and retains the actual floor found in the collision field.
 const grids=new Map();for(const [id,cols] of survey.columns){const b=f.basinSurveys[id],cells=new Map(cols.map(c=>[`${Math.floor((c.x-b.x0)/8)}:${Math.floor((c.y-b.y0)/8)}`,c]));grids.set(id,{...b,cells});}
 const prior=raw?.progress??{},progress={pumpUsed:prior.pumpUsed===true,archiveCleared:prior.archiveCleared===true,archive:prior.archive===true,gallery:prior.gallery===true,complete:prior.complete===true&&prior.archive===true&&prior.gallery===true};const ext=raw?.extension??{},extension={started:progress.complete&&ext.started===true,cleared:progress.complete&&ext.started===true&&ext.cleared===true,sample:progress.complete&&ext.started===true&&ext.cleared===true&&ext.sample===true,complete:progress.complete&&ext.started===true&&ext.cleared===true&&ext.sample===true&&ext.complete===true};
 if(!extension.started||system.switches.get('archive-drain'))setBasinPump(system,'gallery-drain',false);
 return {facility:f,survey,system,grids,progress,extension,energyKJ:clamp(Number.isFinite(raw?.energyKJ)?raw.energyKJ:RIFT_RESERVE_KJ,0,RIFT_RESERVE_KJ),serviceCells:Number.isSafeInteger(raw?.serviceCells)&&raw.serviceCells>=0?raw.serviceCells:0};
}
export const serializeRiftHydrology=h=>h?{basins:serializeBasinSystem(h.system),energyKJ:h.energyKJ,serviceCells:h.serviceCells??0,progress:{...h.progress},extension:{...h.extension}}:null;
export function stepRiftHydrology(h,dt){
 if(!h||!Number.isFinite(dt)||dt<=0)return;
 const s=h.system;
 for(let left=dt;left>1e-8;){
  const step=Math.min(left,100),active=s.switches.get('archive-drain')?'archive-drain':s.switches.get('gallery-drain')?'gallery-drain':null,requested=Boolean(active);
  const poweredMs=requested?Math.min(step,h.energyKJ/RIFT_PUMP_KW*1000):0;
  if(poweredMs>1e-8){
   advanceBasinSystem(s,poweredMs,{powered:id=>id===active});
   if(s.status.get(active)==='flowing')h.energyKJ=Math.max(0,h.energyKJ-RIFT_PUMP_KW*poweredMs/1000);
  }
  if(step-poweredMs>1e-8)advanceBasinSystem(s,step-poweredMs,{powered:()=>false});
  left-=step;
 }
 if(h.progress.pumpUsed&&!h.progress.archiveCleared){const route=riftRouteStatus(h).find(r=>r.basin==='archive');if(route&&!route.unsafe)h.progress.archiveCleared=true;}
 if(h.extension.started&&!h.extension.cleared&&!riftLowerRouteStatus(h).unsafe)h.extension.cleared=true;
}
export function commandRiftPump(h,position,enabled,visible=()=>true,direction='archive'){
 if(!h||!Array.isArray(position)||position.length!==3||!position.every(Number.isFinite)||typeof enabled!=='boolean'||!['archive','gallery'].includes(direction))return 'invalid';
 const panel=h.facility.pumpPanel;
 if(Math.hypot(...position.map((v,i)=>v-panel[i]))>48)return 'out-of-range';
 if(!visible(position,panel))return 'blocked';
 if(direction==='gallery'&&!h.progress.complete)return 'survey-incomplete';const id=direction+'-drain';
 if(!setBasinPump(h.system,id,enabled))return 'invalid';
 if(enabled){setBasinPump(h.system,direction==='archive'?'gallery-drain':'archive-drain',false);if(direction==='archive')h.progress.pumpUsed=true;else h.extension.started=true;}return null;
}
// A field service cell is paid from the explorer's real carried inventory.
// This restores only the finite game reserve, never water or survey flags.
export function commandRiftRecharge(h,position,bag,visible=()=>true){
 if(!h||!Array.isArray(position)||position.length!==3||!position.every(Number.isFinite)||!bag||!Number.isFinite(h.energyKJ)||h.energyKJ<0||h.energyKJ>RIFT_RESERVE_KJ)return 'invalid';const panel=h.facility.pumpPanel;
 if(Math.hypot(...position.map((v,i)=>v-panel[i]))>48)return 'out-of-range';if(!visible(position,panel))return 'blocked';if((riftWaterAt(h,position)?.depth??0)>RIFT_WADE_DEPTH)return 'water-unsafe';
 if(h.system.switches.get('archive-drain')||h.system.switches.get('gallery-drain'))return 'pump-running';
 if(h.energyKJ>RIFT_RESERVE_KJ-RIFT_SERVICE_CELL_KJ+1e-6)return 'reserve-too-full';if(!Number.isSafeInteger(bag.cell)||bag.cell<1)return 'cell-required';
 const count=h.serviceCells??0;if(!Number.isSafeInteger(count+1))return 'invalid';bag.cell--;h.energyKJ=Math.min(RIFT_RESERVE_KJ,h.energyKJ+RIFT_SERVICE_CELL_KJ);h.serviceCells=count+1;return null;
}
export function riftWaterAt(h,p){if(!h)return null;const q=riftCoordinates(h.facility.radius,p);if(!q)return null;for(const [id,b] of h.grids){if(q.x<b.x0||q.x>=b.x1||q.y<b.y0||q.y>=b.y1)continue;const c=b.cells.get(`${Math.floor((q.x-b.x0)/8)}:${Math.floor((q.y-b.y0)/8)}`);if(!c||q.h<c.floor-6||q.h>c.roof+3)continue;const level=floodHeight(h.system,id);if(level<=c.floor)return null;return {basin:id,level,floor:c.floor,depth:Math.max(0,level-q.h),submerged:q.h<level};}return null;}
function routeAt(h,r){
 const grid=h.grids.get(r.basin),sample=grid?.cells.get(`${Math.floor((r.x-grid.x0)/8)}:${Math.floor((r.y-grid.y0)/8)}`),floor=sample?.floor??r.floor,depth=floodDepth(h.system,r.basin,floor);
 // The authored shelf and sampled lattice can differ slightly. Leave a
 // small wading margin so a route marked accessible is usable by the real actor.
 return {...r,floor,depth,unsafe:depth>RIFT_WADE_DEPTH-1.5};
}
export function riftRouteStatus(h){return h.facility.routes.map(r=>routeAt(h,r));}
export function riftLowerRouteStatus(h){return routeAt(h,h.facility.lowerRoute);}

// Readings require an actual reachable terminal and actual safe water. A
// UI click cannot manufacture survey evidence or recover it from afar.
export function commandRiftSurvey(h,position,site,visible=()=>true){
 if(!h||!Array.isArray(position)||position.length!==3||!position.every(Number.isFinite)||!['archive','gallery','panel','gallery-lower','gallery-report'].includes(site))return 'invalid';
 const progress=h.progress,extension=h.extension,target=h.facility.surveyStations[site==='gallery-report'?'panel':site];if(Math.hypot(...position.map((v,i)=>v-target[i]))>42)return 'out-of-range';if(!visible(position,target))return 'blocked';
 if((riftWaterAt(h,position)?.depth??0)>RIFT_WADE_DEPTH)return 'water-unsafe';
 if(site==='gallery-lower'||site==='gallery-report'){
  if(!progress.complete||!extension.started)return 'survey-incomplete';
  if(site==='gallery-lower'){if(extension.sample)return 'already-surveyed';if(!extension.cleared||riftLowerRouteStatus(h).unsafe)return 'gallery-flooded';extension.sample=true;}
  else{if(extension.complete)return 'already-surveyed';if(!extension.sample)return 'survey-incomplete';extension.complete=true;}return null;
 }
 if(site==='archive'){if(progress.archive)return 'already-surveyed';if(!progress.archiveCleared||riftRouteStatus(h).some(r=>r.basin==='archive'&&r.unsafe))return 'archive-flooded';progress.archive=true;}
 else if(site==='gallery'){if(progress.gallery)return 'already-surveyed';progress.gallery=true;}
 else {if(progress.complete)return 'already-surveyed';if(!progress.archive||!progress.gallery)return 'survey-incomplete';progress.complete=true;}
 return null;
}
export function projectRiftHydrology(h){return h?{profile:RIFT_PROFILE,levels:Object.fromEntries([...h.system.basins.keys()].map(id=>[id,Math.round(floodHeight(h.system,id)*100)/100])),energyKJ:Math.round(h.energyKJ),reserveKJ:RIFT_RESERVE_KJ,serviceCellKJ:RIFT_SERVICE_CELL_KJ,serviceCells:h.serviceCells??0,roomForCell:h.energyKJ<=RIFT_RESERVE_KJ-RIFT_SERVICE_CELL_KJ+1e-6,enabled:h.system.switches.get('archive-drain'),progress:{...h.progress},status:h.system.status.get('archive-drain')??'off',galleryEnabled:h.system.switches.get('gallery-drain'),galleryStatus:h.system.status.get('gallery-drain')??'off',extension:{...h.extension,route:{depth:Math.round(riftLowerRouteStatus(h).depth*100)/100,unsafe:riftLowerRouteStatus(h).unsafe}},routes:riftRouteStatus(h).map(r=>({id:r.id,basin:r.basin,depth:Math.round(r.depth*100)/100,unsafe:r.unsafe}))}:null;}

const RIFT_SURVEY_STEPS=Object.freeze([
 ['pumpUsed','Управление водосбором','Запусти местный насос','Найди вход водосбора и подойди к пульту.'],
 ['archiveCleared','Безопасный архив','Физически перекачана вода до безопасного уровня','Следи за уровнями двух бассейнов и остатком энергии. Останови насос после открытия прохода.'],
 ['archive','Архив водосбора','Считаны данные с терминала архива','Пройди к архиву по дну доступного бассейна и считай данные.'],
 ['gallery','Верхняя галерея','Обследован терминал на верхнем переходе','Поднимись на сухой верхний переход к галерее.'],
 ['complete','Сводка обследования','Переданы оба показания на местный пульт','Вернись к пульту, передай данные и выйди на поверхность.']
]);
export function riftSurveyStages(r){const progress=r?.progress??{};return RIFT_SURVEY_STEPS.map(([key,name,label])=>({name,requirements:[{label,done:progress[key]===true}],done:progress[key]===true}));}
export function riftSurveyGuidance(r){const stages=riftSurveyStages(r),index=stages.findIndex(s=>!s.done);if(index<0)return null;return {index,number:index+1,title:stages[index].name,requirement:stages[index].requirements[0].label,action:RIFT_SURVEY_STEPS[index][3],value:0,needed:null,done:0,total:1,lead:null,testPower:false};}
