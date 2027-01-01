import {volumeMissionRemainingLedger} from './volume-mission-ledger.js';
import {volumeMissionYardUnlocked} from '../shared/simulation/volume-mission-yard.js';
import {volumeExpeditionGuidance} from './expedition-guidance.js';
import {volumeCatalogueRows} from '../shared/simulation/volume-catalogue.js';
import {volumeProgrammeStages,volumeSteelUnlocked} from '../shared/simulation/volume-programme.js';
const researchLine=r=>r.done?'✓ '+r.label+(r.needed!==undefined?' '+Math.min(r.value,r.needed)+'/'+r.needed:''):'○ '+r.label+(r.needed!==undefined?' '+Math.min(r.value,r.needed)+'/'+r.needed:'');
import {createGear} from '../shared/simulation/expedition-gear.js';

// Derive a journal from actual shared/solo state. No counters of completed
// tasks are stored separately and no gameplay event can falsely mark a goal.
export function journalState(scene){
  const progress=(scene.snapshot?.research??scene.research)?.volume??{},units=scene.units??[],stages=volumeProgrammeStages(progress,units,{powerOverride:scene.powerOverride});
  const yard=units.find(u=>u.kind==='missionyard'&&u.hp!==0),finished=(progress.firstDeparture??0)>=1,missionStage=finished?4:Math.max(0,Math.min(4,Math.floor(yard?.missionStage??0))),missionMode=finished?'departed':yard?.process??'not-built';
  const missionTitle=finished?'Экспедиция отправлена':missionMode==='departing'?'Экспедиция отправляется':missionMode==='qualified'?'Готовность подтверждена':missionMode==='qualifying'?'Проверка готовности':missionStage===4?'Сборка завершена':'Первая научная экспедиция';
  const missionDetail=finished?'Запуск подтверждён и сохранён. Продолжай исследовать и развивать аванпост.':missionMode==='qualified'?'Отправление требует твоей команды на площадке.':missionMode==='qualifying'?'Поддерживай питание, воду и целостность базы.':missionMode==='departing'?'Последовательность отправления выполняется.':yard?('Сборка '+missionStage+'/4 · открыть панель площадки для требований'):'Развивай добычу, производство и логистику.';
  return {volume:true,structuralLead:volumeSteelUnlocked(progress),waterLead:progress.testAccess===true||(progress.ironDelivered??0)>=1,copperLead:progress.testAccess===true||(progress.ironDelivered??0)>=1,deepLead:progress.testAccess===true||(progress.wireDelivered??0)>=4&&(progress.mechanismDelivered??0)>=2,catalogue:volumeCatalogueRows(progress.catalogue),depth:progress.depth??0,returned:progress.returnedSurveys??0,gear:createGear(scene.gear),stagesDone:stages.filter(s=>s.done).length,stageCount:stages.length,finished,missionTitle,missionDetail,missionStage,missionMode,guidance:volumeExpeditionGuidance(stages,progress,scene.powerOverride),missionLedger:volumeMissionYardUnlocked(progress)||yard?volumeMissionRemainingLedger({yard,units,bag:scene.snapshot?.bag??{},stock:scene.stock??{},finished}):[],goals:stages.map(s=>({title:s.name,description:s.requirements.map(researchLine).join(' • '),done:s.done}))};
}
