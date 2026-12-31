import {createVolumeCatalogue} from './volume-catalogue.js';
// Evidence belongs to the physical spherical expedition, not the old flat
// world technology tree. Counters are bounded and derived only from actual
// server operations; no timer, duplicate unlock or transferred bag claim.
const LIMITS=Object.freeze({handMined:12,drilled:16,smelted:8,factoryExported:8,storedByBelt:8,depth:400,returnedSurveys:2,turretKills:3,defendedWaves:2});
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
 return {last,started:raw?.started===true,deepest:bounded(raw?.deepest,400),mined:bounded(raw?.mined,12)};
}
export function surveyMining(survey,depth,rewards){
 if(!survey?.started||depth<90)return;
 const count=Object.values(rewards??{}).filter(n=>Number.isSafeInteger(n)&&n>0).reduce((a,b)=>a+b,0);
 survey.mined=bounded(survey.mined+count,12);
}
// Only a contiguous physical walk down and back counts. A respawn/teleport,
// disconnect into a new room or random deep save with no previous expedition
// cannot claim a survey. A saved ongoing expedition can be resumed.
export function updateVolumeSurvey(programme,survey,position,depth,{discontinuity=false}={}){
 if(!programme||!survey||!validPosition(position)||!Number.isFinite(depth))return false;
 recordVolumeDepth(programme,depth);
 if(discontinuity||!survey.last||distance(position,survey.last)>120){
  Object.assign(survey,{last:[...position],started:false,deepest:0,mined:0});return false;
 }
 survey.last=[...position];
 if(depth<20){const complete=survey.started&&survey.deepest>=120&&survey.mined>=4;
  if(complete)recordVolumeEvidence(programme,'returnedSurveys');
  Object.assign(survey,{started:true,deepest:0,mined:0});return complete;
 }
 if(survey.started)survey.deepest=Math.max(survey.deepest,bounded(depth,400));
 return false;
}
const requirement=(p,key,needed,label)=>({label,value:p?.[key]??0,needed,done:(p?.[key]??0)>=needed});
const station=(units,kind,label)=>({label,done:units.some(p=>p.kind===kind&&p.hp>0&&p.powered&&p.enabled!==false)});
export function volumeProgrammeStages(programme,units=[],{powerOverride=false}={}){
 const q=(key,n,label)=>requirement(programme,key,n,label),s=(kind,label)=>station(units,kind,label);
 return [
  {name:'Геологоразведка',requirements:[q('handMined',8,'Добыто вручную из физической породы'),q('depth',120,'Освоенная глубина, м'),q('returnedSurveys',1,'Спуск с добычей и живой возврат')]},
  {name:'Первый аванпост',requirements:[{label:'Настоящее местное питание, без тестового режима',done:!powerOverride&&units.some(p=>p.kind==='machine'&&p.hp>0&&p.powered&&p.enabled!==false)},s('drill','Рабочий бур'),q('drilled',8,'Добыто буром из породы')]},
  {name:'Промышленная цепочка',requirements:[s('furnace','Рабочая плавильня'),q('smelted',4,'Произведено готовых материалов'),q('factoryExported',4,'Материалы вышли из производственного буфера'),q('storedByBelt',4,'Единицы груза прибыли по ленте на склад')]},
  {name:'Безопасный периметр',requirements:[s('turret','Подключённая турель'),q('turretKills',1,'Устранено угроз автоматической защитой'),q('defendedWaves',1,'Аванпост пережил атаку')]},
 ].map(stage=>({...stage,done:stage.requirements.every(r=>r.done)}));
}
