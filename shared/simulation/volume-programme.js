import {VOLUME_MISSION_STAGES} from './volume-mission-yard.js';
import {createVolumeCatalogue} from './volume-catalogue.js';
import {volumeDepth} from './planet-volume.js';
// Evidence belongs to the physical spherical expedition, not the old flat
// world technology tree. Counters are bounded and derived only from actual
// server operations; no timer, duplicate unlock or transferred bag claim.
const LIMITS=Object.freeze({handMined:12,drilled:16,smelted:8,factoryExported:8,storedByBelt:8,depth:400,returnedSurveys:2,turretKills:3,defendedWaves:2,deepHematiteReturned:60,deepGraphiteReturned:30,ironProduced:30,ironDelivered:30,haulMaterialDelivered:64,autoHauled:120,autoHematiteDelivered:60,autoGraphiteDelivered:30,autoIronProduced:30,autoIronDelivered:30,waterProduced:24,waterDelivered:24,coolingVerified:1,copperProduced:32,copperDelivered:32,tinProduced:32,tinDelivered:32,siliconProduced:32,siliconDelivered:32,steelProduced:64,steelDelivered:64,frameProduced:32,frameDelivered:32,insulationProduced:32,insulationDelivered:32,sealProduced:32,sealDelivered:32,scienceKitProduced:8,scienceKitDelivered:8,firstDeparture:1,wireProduced:64,wireDelivered:64,contactProduced:32,contactDelivered:32,mechanismProduced:32,mechanismDelivered:32,circuitProduced:32,circuitDelivered:32,cellProduced:32,cellDelivered:32});
const bounded=(n,max)=>Math.max(0,Math.min(max,Number.isFinite(n)?Math.floor(n):0));
export const createVolumeProgramme=(raw={})=>({...Object.fromEntries(Object.entries(LIMITS).map(([k,max])=>[k,bounded(raw?.[k],max)])),catalogue:createVolumeCatalogue(raw?.catalogue)});
export function recordVolumeEvidence(programme,key,quantity=1){
 if(!programme||!Object.hasOwn(LIMITS,key)||!Number.isFinite(quantity)||quantity<=0)return;
 programme[key]=bounded((programme[key]??0)+quantity,LIMITS[key]);
}
export function recordVolumeDepth(programme,depth){
 if(programme)programme.depth=Math.max(programme.depth??0,bounded(depth,LIMITS.depth));
}

const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const validPosition=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
export function createVolumeSurvey(raw={},position=null){
 const last=validPosition(raw?.last)?[...raw.last]:validPosition(position)?[...position]:null;
 return {last,started:raw?.started===true,deepest:bounded(raw?.deepest,400),mined:bounded(raw?.mined,12),hematite:bounded(raw?.hematite,60),graphite:bounded(raw?.graphite,30)};
}
export function surveyMining(survey,depth,rewards,world=null,samples=[]){
 if(!survey?.started||depth<90)return;
 const count=Object.values(rewards??{}).filter(n=>Number.isSafeInteger(n)&&n>0).reduce((a,b)=>a+b,0);
 survey.mined=bounded(survey.mined+count,12);
 if(world)for(const sample of samples){
  if(!validPosition(sample?.point))continue;const at=volumeDepth(world,sample.point);
  if(sample.material==='hematite'&&at>=180)survey.hematite=bounded((survey.hematite??0)+1,60);
  if(sample.material==='resonite'&&at>=100)survey.graphite=bounded((survey.graphite??0)+1,30);
 }
}
// Only a contiguous physical walk down and back counts. A respawn/teleport,
// disconnect into a new room or random deep save with no previous expedition
// cannot claim a survey. A saved ongoing expedition can be resumed.
export function updateVolumeSurvey(programme,survey,position,depth,{discontinuity=false,carried=null}={}){
 if(!programme||!survey||!validPosition(position)||!Number.isFinite(depth))return false;
 recordVolumeDepth(programme,depth);
 if(discontinuity||!survey.last||distance(position,survey.last)>120){
  Object.assign(survey,{last:[...position],started:false,deepest:0,mined:0,hematite:0,graphite:0});return false;
 }
 survey.last=[...position];
 if(depth<20){const complete=survey.started&&survey.deepest>=120&&survey.mined>=4;
  if(complete){
   recordVolumeEvidence(programme,'returnedSurveys');
   // The actual newly excavated deep mineral must also return in the bag.
   // An interrupted survey or a sample left underground cannot claim this.
   if(carried){recordVolumeEvidence(programme,'deepHematiteReturned',Math.min(survey.hematite??0,carried.hematite??0));recordVolumeEvidence(programme,'deepGraphiteReturned',Math.min(survey.graphite??0,carried.resonite??0));}
  }
  Object.assign(survey,{started:true,deepest:0,mined:0,hematite:0,graphite:0});return complete;
 }
 if(survey.started)survey.deepest=Math.max(survey.deepest,bounded(depth,400));
 return false;
}
const requirement=(p,key,needed,label)=>({label,value:p?.[key]??0,needed,done:(p?.[key]??0)>=needed});
const station=(units,kind,label)=>({label,done:units.some(p=>p.kind===kind&&p.hp>0&&p.powered&&p.enabled!==false)});
export const volumeFeederUnlocked=p=>!!p&&(p.testAccess===true||p.autoHauled>=8&&p.autoHematiteDelivered>=2);
export const volumeBatteryUnlocked=p=>!!p&&(p.testAccess===true||p.autoIronDelivered>=30);
export const volumeCoolerUnlocked=p=>!!p&&(p.testAccess===true||p.waterDelivered>=4);
export const volumeAssemblerUnlocked=p=>!!p&&(p.testAccess===true||p.ironDelivered>=1&&p.copperDelivered>=4);
export const volumeMedbayUnlocked=p=>!!p&&(p.testAccess===true||p.ironDelivered>=1);
export const volumeSteelUnlocked=p=>!!p&&(p.testAccess===true||p.circuitDelivered>=2&&p.cellDelivered>=2);
export const volumeHeadUnlocked=p=>!!p&&(p.testAccess===true||p.haulMaterialDelivered>=8);
export function volumeProgrammeStages(programme,units=[],{powerOverride=false}={}){
 const q=(key,n,label)=>requirement(programme,key,n,label),s=(kind,label)=>station(units,kind,label);
 return [
  {name:'Геологоразведка',requirements:[q('handMined',8,'Добыто вручную из физической породы'),q('depth',120,'Освоенная глубина, м'),q('returnedSurveys',1,'Спуск с добычей и живой возврат')]},
  {name:'Первый аванпост',requirements:[{label:'Настоящее местное питание, без тестового режима',done:!powerOverride&&units.some(p=>p.kind==='machine'&&p.hp>0&&p.powered&&p.enabled!==false)},s('drill','Рабочий бур'),q('drilled',8,'Добыто буром из породы')]},
  {name:'Промышленная цепочка',requirements:[s('furnace','Рабочая плавильня'),q('smelted',4,'Произведено готовых материалов'),q('factoryExported',4,'Материалы вышли из производственного буфера'),q('storedByBelt',4,'Единицы груза прибыли по ленте на склад')]},
  {name:'Безопасный периметр',requirements:[s('turret','Подключённая турель'),q('turretKills',1,'Устранено угроз автоматической защитой'),q('defendedWaves',1,'Аванпост пережил атаку')]},
  {name:'Первая шахта',requirements:[q('deepHematiteReturned',2,'Гематит из глубины от 180 м доставлен наверх'),q('deepGraphiteReturned',1,'Графит из глубины от 100 м доставлен наверх'),q('ironProduced',1,'Изготовлено железо в рабочей печи'),q('ironDelivered',1,'Железо из печи прибыло по ленте на склад')]},
  {name:'Грузовая линия',requirements:[{label:'Рабочая шахтная лебёдка с реальным питанием',done:!powerOverride&&units.some(p=>p.kind==='freight'&&p.hp>0&&p.powered&&p.enabled!==false)},q('haulMaterialDelivered',8,'Единицы сырья доставлены физической капсулой наверх')]},
  {name:'Подземная автоматизация',requirements:[q('autoHauled',8,'Сырьё добыто головкой и доставлено без рюкзака'),q('autoHematiteDelivered',2,'Гематит извлечён и поднят автоматически')]},
  {name:'Автоматический выпуск железа',requirements:[q('autoHematiteDelivered',60,'Гематит выпущен подземной автоматикой'),q('autoGraphiteDelivered',30,'Графит выпущен подземной автоматикой'),q('autoIronDelivered',30,'Железо из автоматического сырья поступило на склад')]},
  {name:'Водяной резерв',requirements:[{label:'Лёд извлечён из реальной мерзлотной породы',value:(programme?.catalogue?.ice?.manual??0)+(programme?.catalogue?.ice?.drilled??0),needed:4,done:(programme?.catalogue?.ice?.manual??0)+(programme?.catalogue?.ice?.drilled??0)>=4},q('waterProduced',4,'Партии технической воды выпущены из льда'),q('waterDelivered',4,'Вода с печи поступила по ленте на склад')]},
  {name:'Замкнутый теплоотвод',requirements:[q('coolingVerified',1,'10 с работы водяного контура при действующей плавильне')]},
  {name:'Медная экспедиция',requirements:[{label:'Куприт извлечён из естественной породы',value:(programme?.catalogue?.cuprite?.manual??0)+(programme?.catalogue?.cuprite?.drilled??0),needed:8,done:(programme?.catalogue?.cuprite?.manual??0)+(programme?.catalogue?.cuprite?.drilled??0)>=8},q('copperProduced',4,'Четыре порции меди выпущены из куприта'),q('copperDelivered',4,'Свежая медь поступила по ленте на склад')]},
  {name:'Электромеханическая мастерская',requirements:[s('assembler','Сборочная мастерская с питанием'),q('wireDelivered',4,'Медные проводники выпущены и доставлены на склад'),q('mechanismDelivered',2,'Механические узлы собраны и доставлены по ленте')]},
  {name:'Глубокая минерализация',requirements:[{label:'Касситерит извлечён из естественной породы',value:(programme?.catalogue?.cassiterite?.manual??0)+(programme?.catalogue?.cassiterite?.drilled??0),needed:8,done:(programme?.catalogue?.cassiterite?.manual??0)+(programme?.catalogue?.cassiterite?.drilled??0)>=8},{label:'Самородная сера добыта из естественной породы',value:(programme?.catalogue?.sulfur?.manual??0)+(programme?.catalogue?.sulfur?.drilled??0),needed:4,done:(programme?.catalogue?.sulfur?.manual??0)+(programme?.catalogue?.sulfur?.drilled??0)>=4},q('tinDelivered',4,'Олово выпущено из касситерита и поступило на склад')]},
  {name:'Электроника и резерв',requirements:[q('siliconDelivered',2,'Кремний из кварца доставлен на склад'),q('contactDelivered',4,'Контактные заготовки доставлены'),q('circuitDelivered',2,'Управляющие платы доставлены'),q('cellDelivered',2,'Энергетические ячейки доставлены')]},
  {name:'Конструкционные материалы',requirements:[q('steelDelivered',8,'Конструкционная сталь выпущена и доставлена'),q('frameDelivered',4,'Каркасные детали доставлены'),q('insulationDelivered',2,'Теплоизоляционные панели доставлены'),q('sealDelivered',2,'Уплотнительные комплекты доставлены')]},
  {name:'Научная подготовка',requirements:[q('scienceKitDelivered',1,'Гражданский научный комплект изготовлен и доставлен')]},
  {name:'Экспедиционная сборка',requirements:[s('missionyard','Крупная сборочная площадка с настоящим питанием'),{label:'Завершены этапы гражданской экспедиции',value:Math.max(0,...units.filter(p=>p.kind==='missionyard'&&p.hp>0).map(p=>p.missionStage??0)),needed:VOLUME_MISSION_STAGES.length,done:units.some(p=>p.kind==='missionyard'&&p.hp>0&&p.missionStage===VOLUME_MISSION_STAGES.length)}]},
  {name:'Первый научный запуск',requirements:[q('firstDeparture',1,'Гражданская экспедиция завершила игровую последовательность отправления')]},
 ].map(stage=>({...stage,done:stage.requirements.every(r=>r.done)}));
}
