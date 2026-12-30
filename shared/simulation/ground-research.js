// The ground programme verifies real operations rather than a timer or
// ingredients alone. Evidence belongs to the outpost, not one player's bag.
// Keep bounded counters: once a threshold is fulfilled, no more network
// traffic accumulates for that witness.
const LIMITS=Object.freeze({
 metal:12,iron:8,copper:8,alloy:12,wire:16,mechanism:12,cell:10,circuit:10,matrix:12,
 exported:16,reserveSeconds:12,freight:32,freightDepth:24,autoFreight:12,deepAuto:12,surfaceFreight:32,
});
const clamp=(key,n)=>Math.max(0,Math.min(LIMITS[key],Number.isFinite(n)?Math.floor(n):0));
export function createGroundResearch(raw={}){
 return Object.fromEntries(Object.keys(LIMITS).map(key=>[key,clamp(key,raw?.[key])]));
}
export function recordResearch(research,key,quantity=1){
 if(!research||!Object.hasOwn(LIMITS,key)||!Number.isFinite(quantity)||quantity<=0)return;
 research[key]=clamp(key,(research[key]??0)+quantity);
}
export function recordFreightArrival(research,depth,count,automatic=false){
 if(!research||!Number.isSafeInteger(depth)||depth<1||depth>24||!Number.isSafeInteger(count)||count<=0)return;
 recordResearch(research,'freight',count);
 research.freightDepth=Math.max(research.freightDepth??0,depth);
 if(automatic){recordResearch(research,'autoFreight',count);if(depth>=4)recordResearch(research,'deepAuto',count);}
}
// A live network requirement is checked each time, so dismantling a test
// station or shutting it down before accepting a stage cannot satisfy it.
const powered=p=>p.hp>0&&p.powered&&p.enabled!==false;
const distance=(a,b)=>Math.hypot(a.x+(a.w??0)/2-b.x-(b.w??0)/2,a.y+(a.h??0)/2-b.y-(b.h??0)/2);
const witness=(research,key,n,label)=>({label,value:research?.[key]??0,needed:n,done:(research?.[key]??0)>=n});
const station=(units,kind,label)=>({label,done:units.some(p=>p.kind===kind&&powered(p))});
const core=u=>u.find(p=>p.kind==='relay'&&powered(p));
const field=units=>{const origin=core(units);return {label:'Рабочая мачта разведки не ближе 700 ед. от ядра',done:Boolean(origin&&units.some(p=>p.kind==='beacon'&&powered(p)&&distance(p,origin)>=700))};};
export function researchRequirements(stage,research,units=[]){
 const w=(key,n,label)=>witness(research,key,n,label),s=(kind,label)=>station(units,kind,label);
 switch(stage){
  case 0:return [s('furnace','Рабочая плавильня'),s('synth','Силикатный синтезатор с питанием'),w('metal',4,'Произведено стеклокерамики'),w('alloy',2,'Произведено композита')];
  case 1:return [s('battery','Подключённый накопитель'),s('machine','Рабочий генератор'),w('reserveSeconds',8,'Секунд на реальном резервном питании')];
  case 2:return [s('assembler','Подключённая сборочная мастерская'),s('crate','Рабочий склад'),w('iron',3,'Выплавлено железа'),w('copper',3,'Выплавлено меди'),w('exported',8,'Заводских изделий подано в транспортную линию')];
  case 3:return [s('assembler','Рабочая мастерская'),s('feeder','Перегрузочный узел с питанием'),w('wire',8,'Изготовлено проводников'),w('mechanism',4,'Изготовлено механических узлов')];
  case 4:return [s('freight','Рабочий грузовой подъёмник'),w('freight',8,'Реально поднято единиц сырья'),w('freightDepth',4,'Максимальная глубина, откуда прибыл груз')];
  case 5:return [s('assembler','Рабочая мастерская'),s('workbench','Экспедиционный верстак с питанием'),w('cell',4,'Изготовлено ячеек'),w('circuit',4,'Изготовлено плат')];
  case 6:return [s('fabricator','Рабочий композитный реактор'),s('freight','Рабочий грузовой подъёмник'),w('matrix',4,'Произведено углеродных матриц'),w('autoFreight',2,'Доставлено капсулами и подъёмником')];
  case 7:return [s('freight','Рабочий грузовой подъёмник'),field(units),w('freightDepth',8,'Груз с глубины'),w('deepAuto',4,'Автоматически поднято из пластов 4 и ниже'),w('matrix',8,'Произведено углеродных матриц'),w('surfaceFreight',8,'Груз доставлен между удалёнными терминалами')];
  case 8:return [s('fabricator','Рабочий реактор'),s('assembler','Рабочая мастерская'),s('dampener','Рабочий резонансный глушитель'),s('repairbay','Рабочий ремонтный узел'),w('freightDepth',12,'Груз с глубины'),w('freight',24,'Поднято единиц сырья'),w('circuit',8,'Изготовлено плат'),w('mechanism',8,'Изготовлено механических узлов'),w('matrix',12,'Произведено углеродных матриц'),w('surfaceFreight',16,'Груз доставлен между удалёнными терминалами')];
  default:return [];
 }

}
export const researchReady=(stage,research,units)=>researchRequirements(stage,research,units).every(r=>r.done);
export const researchLine=r=>r.done?'✓ '+r.label+(r.needed!==undefined?' '+Math.min(r.value,r.needed)+'/'+r.needed:''):'○ '+r.label+(r.needed!==undefined?' '+Math.min(r.value,r.needed)+'/'+r.needed:'');
const reserveCarry=new WeakMap();
export function recordReserveUse(research,ms){
 if(!research||!Number.isFinite(ms)||ms<=0||research.reserveSeconds>=LIMITS.reserveSeconds)return;
 const elapsed=(reserveCarry.get(research)??0)+ms,seconds=Math.floor(elapsed/1000);
 reserveCarry.set(research,elapsed-seconds*1000);
 if(seconds)recordResearch(research,'reserveSeconds',seconds);
}
