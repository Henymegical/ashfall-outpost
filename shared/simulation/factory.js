import {volumeMissionYardUnlocked,advanceMissionUnit,VOLUME_MISSION_STAGES,volumeMissionReadiness} from './volume-mission-yard.js';
import {VOLUME_SMELTING_WITNESSES,markVolumeSmeltingWitness,takeVolumeSmeltingWitness} from './volume-smelting-witness.js';
import {VOLUME_ASSEMBLY_EVIDENCE,takeVolumeAssemblyWitness,addVolumeAssemblyWitness} from './volume-assembly-witness.js';
import {volumeFurnaceRate} from './volume-thermal.js';
import {takeVolumeAutoWitness,addVolumeAutoWitness} from './volume-auto-witness.js';
import {recordVolumeEvidence,volumeFeederUnlocked,volumeBatteryUnlocked,volumeCoolerUnlocked,volumeAssemblerUnlocked,volumeMedbayUnlocked} from './volume-programme.js';
import {supplyVolumePower,advanceVolumeEnergy} from './volume-power.js';
import {advanceVolumeDrill} from './volume-industry.js';
import {volumeGridOutput,volumeFootprintCells,volumeGridNeighbor} from './volume-grid.js';
import {emptyMaterials,smeltingJob,smeltingOutputs,VOLUME_SMELTING_OUTPUTS,VOLUME_FURNACE_BYPASS,assemblyState,assemblyOutputsFor,volumeFurnaceOutput,volumeSmeltingSelected} from './materials.js';
import { CELL } from './world.js';
import {MED_READY,advanceRepairStation} from './base-services.js';
import { BUFFER_CAPACITY, freeCapacity, withdrawAll, conveyorResources, acceptsDeposit,totalCargo,freightResources } from './inventory.js';

export const items = {
  drill: ['Бур', 4, 'Стационарные опоры над реальной породой. Добывает выбранное сырьё, не проваливаясь в шахту.'],
  belt: ['Конвейер', 1, 'Переносит груз на соседнюю клетку. Поверни выход для поворота линии.'],
  furnace: ['Плавильня', 5, 'Спекает реголит в керамику, перерабатывает конкретные руды с графитом. Автоматический выбор полностью обеспеченного процесса.'],
  crate: ['Склад', 2, 'Хранит добычу, материалы и походные инъекторы. T/ПКМ — открыть, C — забрать доступное содержимое.'],
  machine: ['Генератор', 6, 'Номинальная мощность 240 кВт, местное поле 480 м на сфере. При перегрузке требуется дополнительный генератор. Нужен активный центр аванпоста.'],
  turret: ['Турель', 5, 'Автоматически обстреливает существ в радиусе 300 единиц.'],
  relay: ['Ядро', 0, 'Центр базы. Переносится между волнами. Пока ядро снято, производство и отсчёт остановлены.'],
  lamp: ['Фонарь', 2, 'Автономный кристаллический светильник. Освещает местность, не расходует топливо. Включается и выключается ПКМ.'],
};
items.medbay=['Медстанция',5,'Загрузи волокно и подай питание. После подготовки восстанавливает до 40 здоровья рядом или упаковывает биогель (+25 HP в походе, K).'];
items.repairbay=['Ремонтный узел',8,'Автоматически расходует 1 реголит за 5 секунд на восстановление до 15 HP в радиусе 224. Сначала ремонтирует ядро, затем самую повреждённую постройку. Принимает руду с конвейера.'];
items.battery=['Резервный накопитель',8,'Запас 4 кВт·ч; заряжается от свободной мощности и отдаёт её при дефиците.'];
items.feeder=['Дозатор',4,'Забирает выбранный материал со склада с обратной стороны и подаёт на конвейер по одному за 0,9 с. T — выбрать фильтр, R — повернуть корпус.'];
items.assembler=['Сборочная мастерская',10,'Выбери технологическую операцию. Из металлов, кремния и других материалов производит проводники, контакты, механические узлы, платы и ячейки.'];
items.freight=['Грузовой подъёмник',12,'Единая физическая линия: лебёдка, кабель, подземная площадка и капсула.'];
items.cooler=['Жидкостный радиатор',6,'Замкнутый водяной контур: установи вплотную к плавильне, залей 4 порции технической воды, подай питание. Радиатору нужен свободный отвод тепла.'];
items.missionyard=['Экспедиционная площадка',16,'Уникальная площадка для поэтапной сборки гражданской исследовательской экспедиции. Принимает партии компонентов со склада и конвейеров.'];
export const slots=Object.keys(items);
// The actual planetary equipment catalogue; progression gates later machines.
export const VOLUME_BASIC_BUILDINGS=Object.freeze(['drill','belt','furnace','crate','machine','turret','relay','lamp']);
export const volumeBuildAvailable=(kind,programme)=>VOLUME_BASIC_BUILDINGS.includes(kind)||(kind==='feeder'&&volumeFeederUnlocked(programme))||(kind==='battery'&&volumeBatteryUnlocked(programme))||(kind==='cooler'&&volumeCoolerUnlocked(programme))||(kind==='assembler'&&volumeAssemblerUnlocked(programme))||(['medbay','repairbay'].includes(kind)&&volumeMedbayUnlocked(programme))||(kind==='missionyard'&&volumeMissionYardUnlocked(programme));
export const directions=[[1,0],[0,1],[-1,0],[0,-1]];
export const outputs=['drill','belt','furnace','feeder','assembler','freight'];
export const footprints={belt:[1,1],crate:[2,1],drill:[2,2],furnace:[2,2],machine:[2,2],turret:[2,2],relay:[4,4],lamp:[1,1],medbay:[2,2],repairbay:[2,2],battery:[2,2],cooler:[2,2],feeder:[1,1],assembler:[2,2],freight:[2,2],missionyard:[4,4]};
export function outputLanes(p){return (p.dir%2===0?p.h:p.w)/CELL;}
function laneOf(p){return Math.max(0,Math.min(outputLanes(p)-1,p.portLane??0));}
export function outputCell(p){
  const [dx,dy]=directions[p.dir];
  const lane=laneOf(p)*CELL;
  const laneX=lane,laneY=lane;
  const raw={x:p.x+(dx>0?p.w:dx<0?-CELL:laneX),y:p.y+(dy>0?p.h:dy<0?-CELL:laneY)};return p.volumeGrid?(volumeGridOutput(p,raw)??raw):raw;
}
// Z selects the next lane on the current face. R alone turns the chassis.
export function rotateOutput(p){
 p.portLane=(laneOf(p)+1)%Math.max(1,outputLanes(p));return p;
}
// R rotates the chassis (and its outlet) by a quarter turn.
export function rotateBody(p){
 const old=p.dir??2,dir=(old+1)%4,[cols,rows]=footprints[p.kind]??[p.w/CELL,p.h/CELL];
 const rotated=p.kind==='crate'&&dir%2===1,previousLane=laneOf(p);p.dir=dir;p.w=(rotated?rows:cols)*CELL;p.h=(rotated?cols:rows)*CELL;
 p.portLane=Math.max(0,Math.min(outputLanes(p)-1,old%2===0?outputLanes(p)-1-previousLane:previousLane));return p;
}
export function outputPort(p){
  const {x,y}=outputCell(p),[dx,dy]=directions[p.dir];
  return {x:x+CELL/2-dx*CELL/2,y:y+CELL/2-dy*CELL/2};
}
// Every belt's incoming heading is derived from its neighbours, not cargo.
export function beltInput(belt,units) {
  const entries=topology(units).incoming.get(belt.x+','+belt.y)??[];
  let first=null;
  for(const entry of entries){if(entry.source===belt||entry.dir===(belt.dir+2)%4)continue;if(entry.dir===belt.dir)return entry.dir;first??=entry.dir;}
  return first??belt.dir;
}
// Layout changes are infrequent compared with 20 Hz factory ticks. Cache only
// topology, never cargo, power or health; verify every structural value to
// handle placement, rotation, relocation, destruction and same-size replacement.
const networkTopology=new WeakMap();
const sameLayout=(record,p)=>record.unit===p&&record.kind===p.kind&&record.x===p.x&&record.y===p.y&&record.w===p.w&&record.h===p.h&&record.dir===p.dir&&record.lane===(p.portLane??0)&&record.volumeGrid===Boolean(p.volumeGrid);
function topology(units){
  let cache=networkTopology.get(units);
  if(cache&&cache.layout.length===units.length&&units.every((p,i)=>sameLayout(cache.layout[i],p)))return cache;
  const incoming=new Map(),cells=new Map(),destinations=new Map(),headings=new Map(),sources=new Map(),arrivalDirs=new Map();
  for(const p of units){
    if(p.volumeGrid){for(const cell of volumeFootprintCells(p))cells.set(cell.x+','+cell.y,p);}else for(let x=p.x;x<p.x+p.w;x+=CELL)for(let y=p.y;y<p.y+p.h;y+=CELL)cells.set(x+','+y,p);
    if(outputs.includes(p.kind)){
      const {x,y,dir}=outputCell(p),key=x+','+y;
      if(!incoming.has(key))incoming.set(key,[]);
      incoming.get(key).push({source:p,dir:dir??p.dir});arrivalDirs.set(p,dir??p.dir);destinations.set(p,key);
    }
  }
  for(const [p,key] of destinations)destinations.set(p,cells.get(key));
  for(const p of units)if(p.kind==='feeder'){const [dx,dy]=directions[p.dir],neighbor=p.volumeGrid?volumeGridNeighbor(p,(p.dir+2)%4):null;sources.set(p,cells.get(neighbor?neighbor.x+','+neighbor.y:(p.x-dx*CELL)+','+(p.y-dy*CELL)));}
  for(const p of units)if(p.kind==='belt'){
    const dirs=(incoming.get(p.x+','+p.y)||[]).filter(entry=>entry.source!==p&&entry.dir!==(p.dir+2)%4).map(entry=>entry.dir);
    headings.set(p,dirs.includes(p.dir)?p.dir:dirs[0]??p.dir);
  }
  cache={layout:units.map(p=>({unit:p,kind:p.kind,x:p.x,y:p.y,w:p.w,h:p.h,dir:p.dir,lane:p.portLane??0,volumeGrid:Boolean(p.volumeGrid)})),destinations,headings,sources,arrivalDirs,incoming};
  networkTopology.set(units,cache);return cache;
}
// The exact set of exported materials used by tick and diagnostics. Ingredients
// that are also outputs of another recipe must remain in the current recipe.
export function cargoOutputResources(p){
 if(p.kind==='assembler'){const input=assemblyState(p).recipe?.input;return assemblyOutputsFor(p).filter(k=>!input?.[k]);}
 return p.kind==='furnace'?[...VOLUME_SMELTING_OUTPUTS,...VOLUME_FURNACE_BYPASS].filter(k=>volumeFurnaceOutput(p,k)):p.kind==='freight'?[...freightResources,'ice']:conveyorResources;
}
// Inspect the adjacent-cell graph used by physical cargo transfer. A loaded
// belt is normal traffic, not a fault; only geometry, power and the actual
// terminal can stop a route. Do not mutate headings or cargo while inspecting.
function traceCargoRoute(source,units){
 const live=units.every(p=>p.hp>0)?units:units.filter(p=>p.hp>0),network=topology(live),visited=new Set(),path=[];
 const result=(status,cell,terminal=null)=>({status,cell,belts:path.length,path,terminal});
 let current=source;
 while(current){
  if(visited.has(current))return result('loop',{x:current.x,y:current.y});
  visited.add(current);
  if(!current.powered||current.hp<=0)return result('unpowered',{x:current.x,y:current.y});
  const cell=outputCell(current),dest=network.destinations.get(current);
  if(!dest)return result('gap',{x:cell.x,y:cell.y});
  if(dest.kind==='belt'){
   if(network.headings.get(dest)!==network.arrivalDirs.get(current))return result('direction',{x:dest.x,y:dest.y});
   path.push(dest);current=dest;continue;
  }
  if(!dest.powered)return result('unpowered',{x:dest.x,y:dest.y});
  return result('terminal',{x:dest.x,y:dest.y},dest);
 }
 return result('gap',null);
}
// Read-only physical receiver, for contextual industry guidance.
export function volumeCargoRouteTerminal(source,units){const r=traceCargoRoute(source,units);return r.status==='terminal'?r.terminal:null;}
// Existing field haul inspector: keep its compatible condensed status contract.
export function volumeCargoRouteStatus(source,units,resources){
 const {status,cell,belts,path,terminal}=traceCargoRoute(source,units);
 if(status!=='terminal')return {status,cell,belts};
 const pending=resources.filter(k=>(source[k]??0)>0||path.some(p=>(p[k]??0)>0)),accepted=pending.filter(k=>acceptsDeposit(terminal,k)),kinds=resources.filter(k=>acceptsDeposit(terminal,k));
 return {status:!kinds.length||pending.length&&!accepted.length?'receiver':pending.length&&accepted.every(k=>freeCapacity(terminal,k)<=0)?'full':'connected',cell,belts,receiver:terminal.kind};
}
// A request doser can return its one pending material to the adjacent source
// when the receiver changes mode. Inspection must not call that a deadlock.
function returningFeederMaterial(p,dest,source){
 if(!p.volumeGrid||p.kind!=='feeder'||p.filter!=='auto'||!p.powered||!dest?.volumeGrid||!dest.powered||!['furnace','assembler','missionyard'].includes(dest.kind)||source?.kind!=='crate'||!source.volumeGrid||!source.powered)return null;
 const held=conveyorResources.find(k=>p[k]>0);
 return held&&(!acceptsDeposit(dest,held)||freeCapacity(dest,held)<=0)&&freeCapacity(source,held)>0?held:null;
}
// Detailed read-only inspection for every surface output. If some materials
// can leave and others cannot, report a partial blockage rather than calling
// the whole route either stalled or healthy. Empty buffers are not evidence
// of successful transport. The number in transit excludes the source unit.
export function volumeOutputRouteDetails(source,units){
 if(!source?.volumeGrid||!outputs.includes(source.kind)||!units.includes(source))return null;
 const {status,cell,belts,path,terminal}=traceCargoRoute(source,units),possible=cargoOutputResources(source),materials=new Map();
 const add=(p,keys,fromSource=false)=>{for(const key of keys){const count=Math.max(0,Number(p[key])||0);if(count){const row=materials.get(key)??{key,source:0,transit:0};row[fromSource?'source':'transit']+=count;materials.set(key,row);}}};
 add(source,possible,true);for(const belt of new Set(path))if(belt!==source)add(belt,conveyorResources);
 const rows=[...materials.values()].map(row=>({...row,status:!terminal?'unknown':!acceptsDeposit(terminal,row.key)?'receiver':freeCapacity(terminal,row.key)<=0?'full':'ready'}));
 const able=rows.filter(r=>r.status==='ready').length,blocked=rows.filter(r=>r.status==='receiver'||r.status==='full');
 const returning=terminal&&belts===0&&source.kind==='feeder'?returningFeederMaterial(source,terminal,topology(units).sources.get(source)):null;
 const outcome=returning?'returning':status!=='terminal'?status:!rows.length?(possible.some(k=>acceptsDeposit(terminal,k))?'empty':'receiver'):!blocked.length?'connected':able?'partial':blocked.every(r=>r.status==='full')?'full':blocked.every(r=>r.status==='receiver')?'receiver':'blocked';
 return {status:outcome,cell,belts,receiver:terminal?.kind??null,returning,sourceCount:rows.reduce((n,r)=>n+r.source,0),transitCount:rows.reduce((n,r)=>n+r.transit,0),rows};
}
export function feederConnection(p,units){const network=topology(units);return {source:network.sources.get(p),destination:network.destinations.get(p),arrivalDir:network.arrivalDirs.get(p)};}
// A local demand dispenser reads ONLY the immediately adjoining machine's
// own buffer. It neither searches other warehouses nor pulls over a belt.
// Fixed single-material filters keep their existing deterministic behavior.
export function feederRequest(p,source,destination){
 if(!p?.volumeGrid||p.filter!=='auto')return conveyorResources.includes(p?.filter)?p.filter:'ore';
 if(source?.kind!=='crate'||!source.volumeGrid||!source.powered||!destination?.volumeGrid||!destination.powered)return null;
 const needed=job=>Object.entries(job.input).find(([key,n])=>(destination[key]??0)<n&&(source[key]??0)>0&&freeCapacity(destination,key)>0&&acceptsDeposit(destination,key))?.[0]??null;
 if(destination.kind==='furnace'){
  const possible=volumeSmeltingSelected(destination).filter(job=>(destination[job.output]??0)+(job.qty??1)<=8&&Object.entries(job.input).every(([key,n])=>(destination[key]??0)+(source[key]??0)>=n));
  const job=possible.find(r=>r.id===destination.process)??possible[0];return job?needed(job):null;
 }
 if(destination.kind==='assembler'){const {recipe,full}=assemblyState(destination);return recipe&&!full?needed(recipe):null;}
 if(destination.kind==='missionyard'){const job=VOLUME_MISSION_STAGES[destination.missionStage??0];return job?needed(job):null;}
 return null;
}

function applyHeadings(network){for(const [belt,dir] of network.headings)belt.inDir=dir;}
export function connectBelts(units){applyHeadings(topology(units));}
export function unit(kind,x,y,dir=2,portLane=0) {
  const [cols,rows]=footprints[kind];
  const rotated=kind==='crate' && dir%2===1;
  const p={kind,volumeGrid:true,x,y,w:(rotated?rows:cols)*CELL,h:(rotated?cols:rows)*CELL,dir,portLane,hp:100,maxHp:100,enabled:true,industryHeld:false,...emptyMaterials(),elapsed:0,filter:kind==='drill'?'auto':'ore',process:kind==='assembler'?'wire':kind==='missionyard'?'idle':'',missionStage:0};
  p.portLane=laneOf(p);
  return p;
}
export function supply(units,powerOverride=false) {
  connectBelts(units);
  return supplyVolumePower(units,powerOverride);
}
export function advanceEnergy(units,dt,powerOverride=false){
  connectBelts(units);
  return advanceVolumeEnergy(units,dt,powerOverride);
}
export function take(p, bag) {
  return withdrawAll(p,bag);
}
export function tick(units,dt,oreCells=[],baseState=null,enemies=baseState?.enemies??[],research=baseState?.research) {
  const network=topology(units);applyHeadings(network);
  for(const p of units) {
    if(p.kind==='missionyard'&&p.volumeGrid&&baseState?.volumeWorld&&p.hp>0){const result=advanceMissionUnit(p,dt,p.powered&&!baseState.powerOverride&&volumeMissionYardUnlocked(research?.volume),volumeMissionReadiness(baseState,p));if(result?.departed)recordVolumeEvidence(research?.volume,'firstDeparture');}
    if(!p.powered) continue;
    if(p.kind==='drill'&&p.volumeGrid&&baseState?.volumeWorld){advanceVolumeDrill(p,dt,baseState);}
    if(p.kind==='furnace'){
      const job=smeltingJob(p);
      if(!job){p.process='';p.elapsed=0;}
      else{
        if(p.process!==job.id){p.process=job.id;p.elapsed=0;}
        p.elapsed+=dt*(p.volumeGrid?volumeFurnaceRate(p):1);
        if(p.elapsed>=job.ms){
          let auto=true;for(const [key,n] of Object.entries(job.input)){const tagged=takeVolumeAutoWitness(p,key,n);if(tagged!==n)auto=false;p[key]-=n;}
          p[job.output]++;if(job.output==='iron'&&auto&&p.volumeGrid&&!baseState?.powerOverride){addVolumeAutoWitness(p,'iron',1);recordVolumeEvidence(research?.volume,'autoIronProduced');}if(p.volumeGrid&&!baseState?.powerOverride){recordVolumeEvidence(research?.volume,'smelted');const witness=VOLUME_SMELTING_WITNESSES[job.output];if(witness){recordVolumeEvidence(research?.volume,witness[1]);markVolumeSmeltingWitness(p,job.output);}}p.elapsed-=job.ms;p.pulse=6;
        }
      }
    }
    if(p.kind==='assembler'){
      const state=assemblyState(p),job=state.recipe;
      if(!state.ready)p.elapsed=0;
      else{
        p.elapsed+=dt;
        if(p.elapsed>=job.ms){
          for(const [key,n] of Object.entries(job.input)){takeVolumeAssemblyWitness(p,key,n);p[key]-=n;}
          p[job.output]+=job.qty;if(p.volumeGrid&&!baseState?.powerOverride){addVolumeAssemblyWitness(p,job.output,job.qty);recordVolumeEvidence(research?.volume,VOLUME_ASSEMBLY_EVIDENCE[job.output]?.[0],job.qty);}p.elapsed-=job.ms;p.pulse=6;
        }
      }
    }
    if(p.kind==='medbay'&&p.fiber>0)p.elapsed=Math.min(MED_READY,p.elapsed+dt);
    if(p.kind==='repairbay')advanceRepairStation(p,units,dt,baseState);
    if(p.kind==='feeder'&&!conveyorResources.some(k=>p[k]>0)){
      const source=network.sources.get(p),key=feederRequest(p,source,network.destinations.get(p));
      if(key&&source?.kind==='crate'&&source.powered&&source[key]>0){const tagged=takeVolumeAutoWitness(source,key,1);source[key]--;p[key]++;if(tagged&&!baseState?.powerOverride)addVolumeAutoWitness(p,key,tagged);p.elapsed=0;source.pulse=6;}
    }
    if(['belt','feeder'].includes(p.kind)&&conveyorResources.some(k=>p[k]>0))p.elapsed=Math.min(900,p.elapsed+dt);
  }
  for(const p of units) {
    if(!p.powered || !outputs.includes(p.kind) || (['belt','feeder'].includes(p.kind) && p.elapsed<900)) continue;
    const candidates=cargoOutputResources(p);
    const dest=network.destinations.get(p);
    if(!dest?.powered) continue;
    // A material already in the one-cell dispenser must not deadlock a mode
    // change. Reverse one actual transfer into its original local warehouse,
    // keeping provenance and capacity; never fabricate receiver stock.
    if(p.kind==='feeder'){
      const source=network.sources.get(p),held=returningFeederMaterial(p,dest,source);
      if(held){const tagged=takeVolumeAutoWitness(p,held,1);p[held]--;source[held]++;if(tagged&&!baseState?.powerOverride)addVolumeAutoWitness(source,held,tagged);p.elapsed=0;source.pulse=6;continue;}
    }
    const cargo=candidates.find(key=>p[key]>0&&freeCapacity(dest,key)>0&&(dest.kind==='belt'?dest.inDir===network.arrivalDirs.get(p):acceptsDeposit(dest,key)));
    if(cargo) {
      const smeltingTagged=takeVolumeSmeltingWitness(p,cargo,1),autoTagged=takeVolumeAutoWitness(p,cargo,1),assemblyTagged=takeVolumeAssemblyWitness(p,cargo,1);
      p[cargo]--;dest[cargo]++;if(autoTagged&&!baseState?.powerOverride){if(cargo==='iron'&&dest.kind==='crate'){if(p.kind==='belt'&&!baseState?.powerOverride)recordVolumeEvidence(research?.volume,'autoIronDelivered');}else addVolumeAutoWitness(dest,cargo,autoTagged);}
      if(smeltingTagged){if(dest.kind==='belt')markVolumeSmeltingWitness(dest,cargo,smeltingTagged);else if(p.kind==='belt'&&dest.kind==='crate'&&!baseState?.powerOverride)recordVolumeEvidence(research?.volume,VOLUME_SMELTING_WITNESSES[cargo]?.[2],smeltingTagged);}
      if(assemblyTagged&&!baseState?.powerOverride){if(dest.kind==='belt')addVolumeAssemblyWitness(dest,cargo,assemblyTagged);else if(p.kind==='belt'&&dest.kind==='crate')recordVolumeEvidence(research?.volume,VOLUME_ASSEMBLY_EVIDENCE[cargo]?.[1],assemblyTagged);}
      // These outputs cannot be manually deposited back into the producing
      // station; switching assembler recipes must not recycle a witness.
      if(p.kind==='furnace'&&!(p.kind==='furnace'&&VOLUME_FURNACE_BYPASS.includes(cargo))){if(p.volumeGrid&&!baseState?.powerOverride)recordVolumeEvidence(research?.volume,'factoryExported');}
      if(p.volumeGrid&&p.kind==='belt'&&dest.kind==='crate'&&!baseState?.powerOverride)recordVolumeEvidence(research?.volume,'storedByBelt');
      if(['belt','feeder'].includes(p.kind)) p.elapsed=0;
      dest.pulse=6;
    }
  }
}

// Testing defaults approved by the owner: every placeable item is stocked.
export const STARTER_STOCK_VERSION=1;
export function createStock() {
  return Object.fromEntries(slots.map(kind=>[kind,kind==='relay'||kind==='missionyard'?0:5]));
}
export function restoreStock(saved,version){
  const stock=createStock();
  for(const kind of slots){
    const value=saved?.[kind];
    if(!Number.isSafeInteger(value)||value<0)continue;
    stock[kind]=version===STARTER_STOCK_VERSION||kind==='relay'?value:Math.max(stock[kind],value);
  }
  return stock;
}
