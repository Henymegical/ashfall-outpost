import {volumeMissionYardUnlocked,advanceMissionUnit,VOLUME_MISSION_STAGES,volumeMissionReadiness} from './volume-mission-yard.js';
import {VOLUME_SMELTING_WITNESSES,markVolumeSmeltingWitness,takeVolumeSmeltingWitness} from './volume-smelting-witness.js';
import {VOLUME_ASSEMBLY_EVIDENCE,takeVolumeAssemblyWitness,addVolumeAssemblyWitness} from './volume-assembly-witness.js';
import {volumeFurnaceRate} from './volume-thermal.js';
import {takeVolumeAutoWitness,addVolumeAutoWitness} from './volume-auto-witness.js';
import {recordVolumeEvidence,volumeFeederUnlocked,volumeBatteryUnlocked,volumeCoolerUnlocked,volumeAssemblerUnlocked,volumeMedbayUnlocked} from './volume-programme.js';
import {supplyVolumePower,advanceVolumeEnergy} from './volume-power.js';
import {advanceVolumeDrill} from './volume-industry.js';
import {volumeGridOutput,volumeFootprintCells,volumeGridNeighbor} from './volume-grid.js';
import {DOCK_CHARGE_MS,dockMaterials} from './surface-transport.js';
import {surfaceRawMaterials,surfaceOreKey} from './surface-geology.js';
import {advanceFreight,freightResources} from './freight.js';
import {recordResearch,recordReserveUse} from './ground-research.js';
import {emptyMaterials,smeltingJob,smeltingOutputs,VOLUME_SMELTING_OUTPUTS,VOLUME_FURNACE_BYPASS,assemblyState,assemblyOutputsFor,volumeFurnaceOutput,volumeSmeltingSelected} from './materials.js';
import {advanceReserve,advanceDampener,hasPoweredCore,hasGenerator,hasReserve,reserveTime} from './base-energy.js';
import { CELL, oreAt } from './world.js';
import {SYNTH_TIME,MED_READY,synthesisReady,advanceRepairStation} from './base-services.js';
import { BUFFER_CAPACITY, freeCapacity, withdrawAll, conveyorResources, acceptsDeposit,totalCargo } from './inventory.js';

export const items = {
  drill: ['Бур', 4, 'Ставится на жилу. Добывает её фактическое сырьё каждые 4 секунды и передаёт по стрелке.'],
  belt: ['Конвейер', 1, 'Переносит груз на соседнюю клетку. Поверни выход для поворота линии.'],
  furnace: ['Плавильня', 5, 'Спекает реголит в керамику, перерабатывает конкретные руды с графитом. Автоматический выбор полностью обеспеченного процесса.'],
  crate: ['Склад', 2, 'Хранит добычу, материалы и походные инъекторы. T/ПКМ — открыть, C — забрать доступное содержимое.'],
  machine: ['Генератор', 6, 'Номинальная мощность 240 кВт, местное поле 480 м на сфере. При перегрузке требуется дополнительный генератор. Нужен активный центр аванпоста.'],
  turret: ['Турель', 5, 'Автоматически обстреливает существ в радиусе 300 единиц.'],
  relay: ['Ядро', 0, 'Центр базы. Переносится между волнами. Пока ядро снято, производство и отсчёт остановлены.'],
  lamp: ['Фонарь', 2, 'Автономный кристаллический светильник. Освещает местность, не расходует топливо. Включается и выключается ПКМ.'],
};
items.synth=['Силикатный синтезатор',7,'Перерабатывает 2 стеклокерамики и 1 кварц в силикатный композит за 5 секунд. Подача через буфер, выход на конвейер.'];
items.medbay=['Медстанция',5,'Загрузи волокно и подай питание. После подготовки восстанавливает до 40 здоровья рядом или упаковывает биогель (+25 HP в походе, K).'];
items.repairbay=['Ремонтный узел',8,'Автоматически расходует 1 реголит за 5 секунд на восстановление до 15 HP в радиусе 224. Сначала ремонтирует ядро, затем самую повреждённую постройку. Принимает руду с конвейера.'];
items.battery=['Резервный накопитель',8,'Заряжается от рабочего генератора. Запас 45 с питает сеть при отключении генератора, пока ядро включено.'];
items.feeder=['Дозатор',4,'Забирает выбранный материал со склада с обратной стороны и подаёт на конвейер по одному за 0,9 с. T — выбрать фильтр, R — повернуть корпус.'];
items.dampener=['Резонансный глушитель',9,'Кристалл даёт 18 секунд поля, которое замедляет враждебную фауну в радиусе 192. Работает только при нападении и питании.'];
items.workbench=['Экспедиционный верстак',8,'Персональные модернизации костюма и резака. Нужны питание, установленный анализатор и материалы из экспедиций.'];
items.fabricator=['Композитный реактор',10,'Перерабатывает графит, две единицы биополимерного сырья и силикатный композит в углеродный композит за 8 секунд. Материалы можно подать через конвейеры, готовая матрица нужна для высших модернизаций.'];
items.beacon=['Мачта разведки',8,'Питаемый полевой ретранслятор наносит на карту территорию в радиусе 9 клеток карты (576 ед.), даже когда исследователь далеко. Привлекает фауну как часть базы.'];
items.assembler=['Сборочная мастерская',10,'Выбери технологическую операцию. Из металлов, кремния и других материалов производит проводники, контакты, механические узлы, платы и ячейки.'];
items.freight=['Грузовой подъёмник',12,'Устанавливается рядом с природным входом. Принимает загруженное в пещере сырьё и физически доставляет его в поверхностный буфер; нужен источник питания. Глубина расширяется модернизациями.'];
items.caveprobe=['Полевой экстрактор',11,'Переносной модуль только для пещеры. Подведи грузовую линию кабелем, установи на открытой грани и забери сырьё из его буфера.'];
items.dock=['Грузовой терминал',14,'После 4-й технологической ступени. Заряжается от сети, отправляет реальную партию до 8 единиц выбранного материала в другой терминал. В режиме приёма выдаёт груз на конвейер.'];
items.cooler=['Жидкостный радиатор',6,'Замкнутый водяной контур: установи вплотную к плавильне, залей 4 порции технической воды, подай питание. Радиатору нужен свободный отвод тепла.'];
items.missionyard=['Экспедиционная площадка',16,'Уникальная площадка для поэтапной сборки гражданской исследовательской экспедиции. Принимает партии компонентов со склада и конвейеров.'];
export const slots=Object.keys(items);
// The planet's first factory slice intentionally exposes only the seven basic
// machines plus the existing relay. Deferred equipment remains serializable.
export const VOLUME_BASIC_BUILDINGS=Object.freeze(['drill','belt','furnace','crate','machine','turret','relay','lamp']);
export const volumeBuildAvailable=(kind,programme)=>VOLUME_BASIC_BUILDINGS.includes(kind)||(kind==='feeder'&&volumeFeederUnlocked(programme))||(kind==='battery'&&volumeBatteryUnlocked(programme))||(kind==='cooler'&&volumeCoolerUnlocked(programme))||(kind==='assembler'&&volumeAssemblerUnlocked(programme))||(['medbay','repairbay'].includes(kind)&&volumeMedbayUnlocked(programme))||(kind==='missionyard'&&volumeMissionYardUnlocked(programme));
export const directions=[[1,0],[0,1],[-1,0],[0,-1]];
export const outputs=['drill','belt','furnace','synth','feeder','fabricator','assembler','freight','dock'];
export const footprints={belt:[1,1],crate:[2,1],drill:[2,2],furnace:[2,2],machine:[2,2],turret:[2,2],relay:[4,4],lamp:[1,1],synth:[2,2],medbay:[2,2],repairbay:[2,2],battery:[2,2],cooler:[2,2],dampener:[2,2],feeder:[1,1],workbench:[2,2],fabricator:[2,2],beacon:[1,1],assembler:[2,2],freight:[2,2],caveprobe:[1,1],dock:[3,2],missionyard:[4,4]};
export function outputLanes(p){return (p.dir%2===0?p.h:p.w)/CELL;}
function laneOf(p){return Math.max(0,Math.min(outputLanes(p)-1,p.portLane??0));}
export function outputCell(p){
  const [dx,dy]=directions[p.dir];
  const lane=laneOf(p)*CELL;
  const laneX=lane,laneY=lane;
  const raw={x:p.x+(dx>0?p.w:dx<0?-CELL:laneX),y:p.y+(dy>0?p.h:dy<0?-CELL:laneY)};return p.volumeGrid?(volumeGridOutput(p,raw)??raw):raw;
}
// Walk the entire perimeter clockwise, one grid-cell outlet at a time.
export function rotateOutput(p){
  // Spherical construction: Z changes only the lane of the chosen face.
  // R is the only control that changes the chassis and its output direction.
  if(p.volumeGrid){p.portLane=(laneOf(p)+1)%Math.max(1,outputLanes(p));return p;}
  const step=p.dir===0||p.dir===3?1:-1;
  const next=laneOf(p)+step;
  if(next>=0&&next<outputLanes(p))p.portLane=next;
  else{
    p.dir=(p.dir+1)%4;
    p.portLane=p.dir===0||p.dir===3?0:outputLanes(p)-1;
  }
  return p;
}
// R rotates the chassis (and its outlet) by a quarter turn. Z may still
// enumerate individual outlet lanes in the old controls.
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
export function drillContact(p) {return {x:p.x+p.w/2,y:p.y+p.h/2};}
export function drillOre(p,cells){
  const {x,y}=drillContact(p);
  // The centred cutting head straddles the four cells of the rig.
  const exposed=[];
  for(const [dx,dy] of [[1,1],[-1,1],[1,-1],[-1,-1]]){
    const ore=oreAt(cells,x+dx,y+dy);if(ore&&!exposed.includes(ore))exposed.push(ore);
  }
  // An actual mixed mineral/regolith pad can be surveyed before construction.
  // Automatic mode prefers the exposed mineral; a paid rig may also choose
  // a specific raw material without pretending to reach beyond its footprint.
  if(surfaceRawMaterials.includes(p.filter))return exposed.find(o=>surfaceOreKey(o)===p.filter);
  return exposed.find(o=>surfaceOreKey(o)!=='ore')??exposed[0];
}
export function unit(kind,x,y,dir=2,portLane=0) {
  const [cols,rows]=footprints[kind];
  const rotated=kind==='crate' && dir%2===1;
  const p={kind,x,y,w:(rotated?rows:cols)*CELL,h:(rotated?cols:rows)*CELL,dir,portLane,hp:100,maxHp:100,enabled:true,...emptyMaterials(),elapsed:0,filter:kind==='drill'?'auto':'ore',process:kind==='assembler'?'wire':kind==='missionyard'?'idle':'',missionStage:0,freightLevel:0,freightDepth:0,freightCount:0,freightAutomatic:false,routeTo:''};
  p.portLane=laneOf(p);
  return p;
}
export function supply(units,powerOverride=false) {
  connectBelts(units);
  if(units.some(p=>p.volumeGrid))return supplyVolumePower(units,powerOverride);
  const online=Boolean(powerOverride)||(hasPoweredCore(units)&&(hasGenerator(units)||hasReserve(units)));
  for(const p of units) p.powered=p.enabled && (online || p.kind==='machine' || p.kind==='lamp');
  return online;
}
export function advanceEnergy(units,dt,powerOverride=false,research=null){
  if(units.some(p=>p.volumeGrid)){connectBelts(units);return advanceVolumeEnergy(units,dt,powerOverride);}
  const before=research?reserveTime(units):0;advanceReserve(units,dt,powerOverride);
  if(research&&!powerOverride)recordReserveUse(research,before-reserveTime(units));
  return supply(units,powerOverride);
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
    else if(p.kind==='drill'){
      const deposit=drillOre(p,oreCells),material=deposit?surfaceOreKey(deposit):'';
      if(p.process&&p.process!==material)p.elapsed=0;
      p.deposit=deposit;p.process=material;
      if(deposit&&totalCargo(p)<BUFFER_CAPACITY){
        p.elapsed+=dt;
        if(p.elapsed>=4000){p[material]=(p[material]??0)+1;deposit.reserve--;p.elapsed-=4000;}
      }
    }
    if(p.kind==='furnace'){
      const job=smeltingJob(p);
      if(!job){p.process='';p.elapsed=0;}
      else{
        if(p.process!==job.id){p.process=job.id;p.elapsed=0;}
        p.elapsed+=dt*(p.volumeGrid?volumeFurnaceRate(p):1);
        if(p.elapsed>=job.ms){
          let auto=true;for(const [key,n] of Object.entries(job.input)){const tagged=takeVolumeAutoWitness(p,key,n);if(tagged!==n)auto=false;p[key]-=n;}
          p[job.output]++;if(job.output==='iron'&&auto&&p.volumeGrid&&!baseState?.powerOverride){addVolumeAutoWitness(p,'iron',1);recordVolumeEvidence(research?.volume,'autoIronProduced');}recordResearch(research,job.output);if(p.volumeGrid&&!baseState?.powerOverride){recordVolumeEvidence(research?.volume,'smelted');const witness=VOLUME_SMELTING_WITNESSES[job.output];if(witness){recordVolumeEvidence(research?.volume,witness[1]);markVolumeSmeltingWitness(p,job.output);}}p.elapsed-=job.ms;p.pulse=6;
        }
      }
    }
    if(p.kind==='freight'&&!p.volumeGrid)advanceFreight(p,dt,research);
    if(p.kind==='dock')p.elapsed=Math.min(DOCK_CHARGE_MS,p.elapsed+dt);
    if(p.kind==='assembler'){
      const state=assemblyState(p),job=state.recipe;
      if(!state.ready)p.elapsed=0;
      else{
        p.elapsed+=dt;
        if(p.elapsed>=job.ms){
          for(const [key,n] of Object.entries(job.input)){takeVolumeAssemblyWitness(p,key,n);p[key]-=n;}
          p[job.output]+=job.qty;recordResearch(research,job.output,job.qty);if(p.volumeGrid&&!baseState?.powerOverride){addVolumeAssemblyWitness(p,job.output,job.qty);recordVolumeEvidence(research?.volume,VOLUME_ASSEMBLY_EVIDENCE[job.output]?.[0],job.qty);}p.elapsed-=job.ms;p.pulse=6;
        }
      }
    }
    if(p.kind==='synth'&&synthesisReady(p)){p.elapsed+=dt;if(p.elapsed>=SYNTH_TIME){p.metal-=2;p.crystal--;p.alloy++;recordResearch(research,'alloy');p.elapsed-=SYNTH_TIME;p.pulse=6;}}
    if(p.kind==='fabricator'&&p.resonite>=1&&p.membrane>=2&&p.alloy>=1&&p.matrix<BUFFER_CAPACITY){p.elapsed+=dt;if(p.elapsed>=8000){p.resonite--;p.membrane-=2;p.alloy--;p.matrix++;recordResearch(research,'matrix');p.elapsed-=8000;p.pulse=6;}}
    if(p.kind==='medbay'&&p.fiber>0)p.elapsed=Math.min(MED_READY,p.elapsed+dt);
    if(p.kind==='repairbay')advanceRepairStation(p,units,dt,baseState);
    if(p.kind==='dampener')advanceDampener(p,enemies,dt);
    if(p.kind==='feeder'&&!conveyorResources.some(k=>p[k]>0)){
      const source=network.sources.get(p),key=feederRequest(p,source,network.destinations.get(p));
      if(key&&source?.kind==='crate'&&source.powered&&source[key]>0){const tagged=takeVolumeAutoWitness(source,key,1);source[key]--;p[key]++;if(tagged&&!baseState?.powerOverride)addVolumeAutoWitness(p,key,tagged);p.elapsed=0;source.pulse=6;}
    }
    if(['belt','feeder'].includes(p.kind)&&conveyorResources.some(k=>p[k]>0))p.elapsed=Math.min(900,p.elapsed+dt);
  }
  for(const p of units) {
    if(!p.powered || !outputs.includes(p.kind) || (['belt','feeder'].includes(p.kind) && p.elapsed<900)) continue;
    const candidates=p.kind==='fabricator'?['matrix']:p.kind==='synth'?['alloy']:p.kind==='furnace'?(p.volumeGrid?[...VOLUME_SMELTING_OUTPUTS,...VOLUME_FURNACE_BYPASS].filter(k=>volumeFurnaceOutput(p,k)):smeltingOutputs):p.kind==='freight'?(p.volumeGrid?[...freightResources,'ice']:freightResources):p.kind==='dock'?(p.routeTo?[]:dockMaterials):p.kind==='assembler'?assemblyOutputsFor(p).filter(k=>!assemblyState(p).recipe?.input[k]):p.kind==='drill'?(p.volumeGrid?conveyorResources:surfaceRawMaterials):conveyorResources;
    const dest=network.destinations.get(p);
    if(!dest?.powered) continue;
    // A material already in the one-cell dispenser must not deadlock a mode
    // change. Reverse one actual transfer into its original local warehouse,
    // keeping provenance and capacity; never fabricate receiver stock.
    if(p.volumeGrid&&p.kind==='feeder'&&p.filter==='auto'&&dest.volumeGrid&&['furnace','assembler','missionyard'].includes(dest.kind)){
      const held=conveyorResources.find(k=>p[k]>0),source=network.sources.get(p);
      if(held&&(!acceptsDeposit(dest,held)||freeCapacity(dest,held)<=0)&&source?.kind==='crate'&&source.volumeGrid&&source.powered&&freeCapacity(source,held)>0){const tagged=takeVolumeAutoWitness(p,held,1);p[held]--;source[held]++;if(tagged&&!baseState?.powerOverride)addVolumeAutoWitness(source,held,tagged);p.elapsed=0;source.pulse=6;continue;}
    }
    const cargo=candidates.find(key=>p[key]>0&&freeCapacity(dest,key)>0&&(dest.kind==='belt'?dest.inDir===network.arrivalDirs.get(p):acceptsDeposit(dest,key)));
    if(cargo) {
      const smeltingTagged=takeVolumeSmeltingWitness(p,cargo,1),autoTagged=takeVolumeAutoWitness(p,cargo,1),assemblyTagged=takeVolumeAssemblyWitness(p,cargo,1);
      p[cargo]--;dest[cargo]++;if(autoTagged&&!baseState?.powerOverride){if(cargo==='iron'&&dest.kind==='crate'){if(p.kind==='belt'&&!baseState?.powerOverride)recordVolumeEvidence(research?.volume,'autoIronDelivered');}else addVolumeAutoWitness(dest,cargo,autoTagged);}
      if(smeltingTagged){if(dest.kind==='belt')markVolumeSmeltingWitness(dest,cargo,smeltingTagged);else if(p.kind==='belt'&&dest.kind==='crate'&&!baseState?.powerOverride)recordVolumeEvidence(research?.volume,VOLUME_SMELTING_WITNESSES[cargo]?.[2],smeltingTagged);}
      if(assemblyTagged&&!baseState?.powerOverride){if(dest.kind==='belt')addVolumeAssemblyWitness(dest,cargo,assemblyTagged);else if(p.kind==='belt'&&dest.kind==='crate')recordVolumeEvidence(research?.volume,VOLUME_ASSEMBLY_EVIDENCE[cargo]?.[1],assemblyTagged);}
      // These outputs cannot be manually deposited back into the producing
      // station; switching assembler recipes must not recycle a witness.
      if(['furnace','synth','fabricator'].includes(p.kind)&&!(p.kind==='furnace'&&VOLUME_FURNACE_BYPASS.includes(cargo))){recordResearch(research,'exported');if(p.volumeGrid&&!baseState?.powerOverride)recordVolumeEvidence(research?.volume,'factoryExported');}
      if(p.volumeGrid&&p.kind==='belt'&&dest.kind==='crate'&&!baseState?.powerOverride)recordVolumeEvidence(research?.volume,'storedByBelt');
      if(['belt','feeder'].includes(p.kind)) p.elapsed=0;
      dest.pulse=6;
    }
  }
}

export function createStartingUnits() {
  return [
    unit('relay', 1088, 832),
    unit('machine', 1344, 960),
    unit('drill', 1216, 1088),
    unit('belt', 1184, 1088),
    unit('belt', 1152, 1088),
    unit('furnace', 1088, 1088),
    unit('crate', 1024, 1088),
  ];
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
