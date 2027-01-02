// Bounded basin hydrology for an expedition facility. Water is an actual
// conserved quantity, not a rising timer or a voxel per droplet. Each column
// is a sample of the same walkable geometry, in a common gravity-height datum.
const EPS=1e-8,MAX_STEP_MS=100;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const finite=(v,label)=>{if(!Number.isFinite(v))throw Error('Invalid '+label);return v;};
const named=(s,label)=>{if(typeof s!=='string'||!s.length||s.length>64)throw Error('Invalid '+label);return s;};
const byId=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0;

// Integrate a hypsometric curve exactly between actual sampled floor/ceiling
// heights. A horizontal free surface cuts the columns; submerged volume is
// sum(area * occupied vertical height). Different-width terraces therefore
// change fill rate, not just appearance. Disconnected vertical gaps require
// separate basins rather than silently permitting water through rock.
export function compileFloodBasin({id,columns,initialVolume=0}){
 named(id,'basin');if(!Array.isArray(columns)||!columns.length||columns.length>4096)throw Error('Invalid basin columns');
 const events=new Map();for(const c of columns){const lo=finite(c.floor,'floor'),hi=finite(c.roof,'roof'),area=finite(c.area,'area');if(!(hi>lo&&area>0))throw Error('Invalid basin column');events.set(lo,(events.get(lo)??0)+area);events.set(hi,(events.get(hi)??0)-area);}
 const heights=[...events.keys()].sort((a,b)=>a-b),segments=[];let area=0,volume=0;
 for(let i=0;i<heights.length-1;i++){const low=heights[i],high=heights[i+1];area+=events.get(low);if(area<=EPS)throw Error('Disconnected basin elevations');const top=volume+area*(high-low);segments.push(Object.freeze({low,high,area,bottom:volume,top}));volume=top;}
 if(!(volume>0&&Number.isFinite(volume)))throw Error('Invalid basin capacity');finite(initialVolume,'initial water');if(initialVolume<0||initialVolume>volume)throw Error('Initial water outside basin capacity');
 return Object.freeze({id,floor:heights[0],roof:heights.at(-1),capacity:volume,initialVolume,segments:Object.freeze(segments)});
}
function lowerBound(a,predicate){let l=0,r=a.length-1;while(l<r){const m=(l+r)>>1;if(predicate(a[m]))r=m;else l=m+1;}return a[l];}
export function basinLevel(basin,water){const v=clamp(finite(water,'water volume'),0,basin.capacity);if(v<=0)return basin.floor;if(v>=basin.capacity)return basin.roof;const s=lowerBound(basin.segments,x=>x.top>=v);return s.low+(v-s.bottom)/s.area;}
export function basinVolumeAt(basin,height){if(!Number.isFinite(height))throw Error('Invalid water height');if(height<=basin.floor)return 0;if(height>=basin.roof)return basin.capacity;const s=lowerBound(basin.segments,x=>x.high>=height);return s.bottom+s.area*(height-s.low);}
const end=(value,basins)=>{if(!basins.has(value))throw Error('Unknown hydraulic endpoint');return value;};
function structureList(raw,compile){const out=[];const ids=new Set();for(const r of raw??[]){const node=compile(r);if(ids.has(node.id))throw Error('Duplicate hydraulic structure');ids.add(node.id);out.push(Object.freeze(node));}return out.sort(byId);}
export function createBasinSystem(definition,raw={}){
 raw??={};const basins=new Map();for(const d of definition.basins??[]){const b=compileFloodBasin(d);if(basins.has(b.id))throw Error('Duplicate basin');basins.set(b.id,b);}if(!basins.size||basins.size>64)throw Error('Invalid basin count');
 const channels=structureList(definition.channels,c=>{const a=end(c.a,basins),b=end(c.b,basins),sill=finite(c.sill,'sill'),conductance=finite(c.conductance,'conductance'),maxRate=finite(c.maxRate,'channel rate');if(a===b||conductance<=0||maxRate<=0||sill>=Math.min(basins.get(a).roof,basins.get(b).roof))throw Error('Invalid channel');return {id:named(c.id,'channel id'),a,b,sill,conductance,maxRate,initialOpen:c.open!==false};});
 const pumps=structureList(definition.pumps,p=>{const from=end(p.from,basins),to=end(p.to,basins),intake=finite(p.intake,'intake'),outlet=finite(p.outlet,'outlet'),maxLift=finite(p.maxLift,'lift'),rate=finite(p.rate,'pump rate');if(from===to||maxLift<=0||rate<=0||intake>=basins.get(from).roof||outlet>basins.get(to).roof)throw Error('Invalid pump');return {id:named(p.id,'pump id'),from,to,intake,outlet,maxLift,rate,initialEnabled:p.enabled===true};});
 if(channels.length+pumps.length>192)throw Error('Too many hydraulic connections');if(new Set([...channels,...pumps].map(p=>p.id)).size!==channels.length+pumps.length)throw Error('Duplicate hydraulic structure');
 const volumes=new Map();for(const [id,b] of basins){const v=Object.hasOwn(raw.volumes??{},id)?finite(raw.volumes[id],'saved water'):b.initialVolume;if(v< -EPS||v>b.capacity+EPS)throw Error('Saved water outside basin capacity');volumes.set(id,clamp(v,0,b.capacity));}
 const gates=new Map(channels.map(c=>[c.id,typeof raw.gates?.[c.id]==='boolean'?raw.gates[c.id]:c.initialOpen]));
 const switches=new Map(pumps.map(p=>[p.id,typeof raw.switches?.[p.id]==='boolean'?raw.switches[p.id]:p.initialEnabled]));
 return {basins,channels,pumps,volumes,gates,switches,flows:new Map(),status:new Map(),elapsed:Math.max(0,Number.isFinite(raw.elapsed)?raw.elapsed:0)};
}
export const serializeBasinSystem=s=>({version:1,volumes:Object.fromEntries(s.volumes),gates:Object.fromEntries(s.gates),switches:Object.fromEntries(s.switches),elapsed:s.elapsed});
export const totalBasinWater=s=>[...s.volumes.values()].reduce((a,b)=>a+b,0);
export const floodHeight=(s,id)=>basinLevel(s.basins.get(id),s.volumes.get(id));
export const floodDepth=(s,id,floor)=>Math.max(0,floodHeight(s,id)-floor);
export function setBasinGate(s,id,open){if(!s.gates.has(id)||typeof open!=='boolean')return false;s.gates.set(id,open);return true;}
export function setBasinPump(s,id,enabled){if(!s.switches.has(id)||typeof enabled!=='boolean')return false;s.switches.set(id,enabled);return true;}
// Passive flow may only lower the source to the greater of the sill and the
// receiver's equalized surface. A bisection is bounded; no unbounded fluid
// solver or oscillating explicit timestep. Pump instead has a real intake,
// discharge height and finite pressure head, plus a power authorization input.
function passiveLimit(a,b,av,bv,sill){let lo=0,hi=Math.min(Math.max(0,av-basinVolumeAt(a,sill)),Math.max(0,b.capacity-bv));if(!hi)return 0;
 if(basinLevel(a,av-hi)>=Math.max(sill,basinLevel(b,bv+hi))-EPS)return hi;
 for(let i=0;i<20;i++){const m=(lo+hi)/2;if(basinLevel(a,av-m)>Math.max(sill,basinLevel(b,bv+m)))lo=m;else hi=m;}return lo;}
const groupBy=(list,key)=>{const out=new Map();for(const p of list){const k=p[key];if(!out.has(k))out.set(k,[]);out.get(k).push(p);}return out;};
function tick(s,ms,powered){const sec=ms/1000,proposals=[],levels=new Map([...s.basins].map(([id,b])=>[id,basinLevel(b,s.volumes.get(id))]));
 s.flows.clear();s.status.clear();
 for(const c of s.channels){if(!s.gates.get(c.id)){s.status.set(c.id,'closed');continue;}
  const a=levels.get(c.a),b=levels.get(c.b),from=a>=b?c.a:c.b,to=from===c.a?c.b:c.a,head=levels.get(from)-Math.max(c.sill,levels.get(to));if(head<=1e-5){s.status.set(c.id,'balanced');continue;}
  const src=s.basins.get(from),dst=s.basins.get(to),available=s.volumes.get(from),space=s.volumes.get(to),limit=passiveLimit(src,dst,available,space,c.sill),amount=Math.min(c.maxRate*sec,c.conductance*Math.sqrt(head)*sec,limit);
  if(amount>EPS)proposals.push({id:c.id,kind:'channel',from,to,floor:c.sill,amount});else s.status.set(c.id,'blocked');
 }
 for(const p of s.pumps){if(!s.switches.get(p.id)){s.status.set(p.id,'off');continue;}if(!powered(p.id)){s.status.set(p.id,'no-power');continue;}
  const from=levels.get(p.from),to=levels.get(p.to),head=Math.max(0,Math.max(to,p.outlet)-from),source=s.basins.get(p.from),destination=s.basins.get(p.to);
  const available=Math.max(0,s.volumes.get(p.from)-basinVolumeAt(source,p.intake)),space=destination.capacity-s.volumes.get(p.to);
  if(available<=EPS){s.status.set(p.id,'dry');continue;}if(space<=EPS){s.status.set(p.id,'full');continue;}if(head>=p.maxLift){s.status.set(p.id,'head-limit');continue;}
  const amount=Math.min(available,space,p.rate*Math.sqrt(1-head/p.maxLift)*sec);if(amount>EPS)proposals.push({id:p.id,kind:'pump',from:p.from,to:p.to,floor:p.intake,amount});
 }
 // Source budgets are shared among simultaneous outlets. Higher intakes are
 // funded only from water above their floor; lower intakes can use remaining
 // deeper water. Equal-height outlets share proportionally, independent of
 // object insertion order. Receiver capacity is also allocated proportionally.
 for(const [id,flows] of groupBy(proposals,'from')){const b=s.basins.get(id),v=s.volumes.get(id),thresholds=[...new Set(flows.map(p=>p.floor))].sort((a,b)=>b-a);let spent=0;
  for(const z of thresholds){const subset=flows.filter(p=>p.floor===z),total=subset.reduce((sum,p)=>sum+p.amount,0),budget=Math.max(0,v-basinVolumeAt(b,z)-spent),scale=Math.min(1,budget/Math.max(EPS,total));for(const p of subset){p.amount*=scale;spent+=p.amount;}}
 }
 for(const [id,flows] of groupBy(proposals,'to')){const total=flows.reduce((sum,p)=>sum+p.amount,0),space=Math.max(0,s.basins.get(id).capacity-s.volumes.get(id)),scale=Math.min(1,space/Math.max(EPS,total));for(const p of flows)p.amount*=scale;}
 const delta=new Map([...s.basins.keys()].map(id=>[id,0]));for(const p of proposals.sort(byId)){if(p.amount<=EPS){s.status.set(p.id,'blocked');continue;}delta.set(p.from,delta.get(p.from)-p.amount);delta.set(p.to,delta.get(p.to)+p.amount);s.flows.set(p.id,{from:p.from,to:p.to,rate:p.amount/sec,amount:p.amount});s.status.set(p.id,'flowing');}
 for(const [id,d] of delta){const next=s.volumes.get(id)+d,cap=s.basins.get(id).capacity;if(next< -EPS||next>cap+EPS)throw Error('Hydraulic mass overflow');s.volumes.set(id,clamp(next,0,cap));}s.elapsed+=ms;
}
export function advanceBasinSystem(s,dt,{powered=()=>false}={}){if(!Number.isFinite(dt)||dt<=0)return;if(typeof powered!=='function')throw Error('Invalid hydraulic power source');for(let left=dt;left>EPS;left-=MAX_STEP_MS)tick(s,Math.min(left,MAX_STEP_MS),powered);}
// Route markers are derived from actual local floor heights. A real doorway
// may become impassable when the water moves, not because a timer expired.
export function floodRouteState(s,segments,{maxWade=1.2}={}){return segments.map(p=>({id:p.id,basin:p.basin,depth:floodDepth(s,p.basin,p.floor),blocked:floodDepth(s,p.basin,p.floor)>maxWade}));}

// Sample the authoritative density field along gravity-height columns. The
// surveyed patch and the rendered water must use this same footprint; the
// mesh can later clip each wet cell at the actual level. Open or disconnected
// columns are not silently counted as sealed reservoir capacity.
export function sampleFloodColumns({pointAt,density,x0,x1,y0,y1,cellSize,minHeight,maxHeight,probeHeight,verticalStep=4,roofAtProbe=false}){
 if(typeof pointAt!=='function'||typeof density!=='function')throw Error('Missing basin geometry sampler');for(const [v,k] of [[x0,'x0'],[x1,'x1'],[y0,'y0'],[y1,'y1'],[cellSize,'cell size'],[minHeight,'min height'],[maxHeight,'max height'],[probeHeight,'probe height'],[verticalStep,'vertical step']])finite(v,k);
 if(x1<=x0||y1<=y0||cellSize<=0||verticalStep<=0||probeHeight<=minHeight||probeHeight>=maxHeight||Math.ceil((x1-x0)/cellSize)*Math.ceil((y1-y0)/cellSize)>4096)throw Error('Invalid surveyed basin bounds');
 const difference=(a,b)=>a.map((v,i)=>v-b[i]),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],length=a=>Math.hypot(...a),columns=[];
 for(let x=x0;x<x1;x+=cellSize)for(let y=y0;y<y1;y+=cellSize){const w=Math.min(cellSize,x1-x),h=Math.min(cellSize,y1-y),cx=x+w/2,cy=y+h/2,at=z=>finite(density(pointAt(cx,cy,z)),'sampled density');if(at(probeHeight)>=0)continue;
  const boundary=(direction)=>{let inside=probeHeight,outside=inside;for(;;){const next=clamp(outside+direction*verticalStep,minHeight,maxHeight);if(next===outside)return null;if(at(next)>=0){outside=next;break;}inside=outside=next;}for(let i=0;i<12;i++){const m=(inside+outside)/2;if(at(m)<0)inside=m;else outside=m;}return (inside+outside)/2;};
  // An explicitly capped reservoir integrates only below its surveyed
  // maximum water level. Air above that level (including an open throat)
  // is not an invented solid roof and contributes no reservoir volume.
  const floor=boundary(-1),roof=roofAtProbe?probeHeight:boundary(1);if(floor===null||roof===null||roof-floor<EPS)continue;
  const a=pointAt(x,y,probeHeight),b=pointAt(x+w,y,probeHeight),c=pointAt(x,y+h,probeHeight),d=pointAt(x+w,y+h,probeHeight),area=(length(cross(difference(b,a),difference(c,a)))+length(cross(difference(c,d),difference(b,d))))/2;
  if(area>EPS)columns.push({x,y,w,h,floor,roof,area});
 }
 return columns;
}
// Geometry-only surface patches. The caller must render them with depth,
// transparency and the same radial pointAt, never a camera-facing billboard.
export function floodSurfacePatches(columns,level,pointAt){return columns.filter(c=>level>c.floor+EPS&&level<c.roof-EPS).map(c=>({corners:[pointAt(c.x,c.y,level),pointAt(c.x+c.w,c.y,level),pointAt(c.x+c.w,c.y+c.h,level),pointAt(c.x,c.y+c.h,level)],depth:level-c.floor}));}
