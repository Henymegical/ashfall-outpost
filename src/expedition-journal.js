import {volumeCatalogueRows} from '../shared/simulation/volume-catalogue.js';
import {volumeProgrammeStages,volumeSteelUnlocked} from '../shared/simulation/volume-programme.js';
import {researchRequirements,researchLine} from '../shared/simulation/ground-research.js';
import {ROCKET_MODULES,rocketModuleRecipe} from '../shared/simulation/base-services.js';
import {MAX_CAVE_SECTOR} from '../shared/simulation/cave-sector.js';
import {createGear,gearRecipe,MAX_GEAR_LEVEL} from '../shared/simulation/expedition-gear.js';

// Derive a journal from actual shared/solo state. No counters of completed
// tasks are stored separately and no gameplay event can falsely mark a goal.
export function journalState(scene){
 if(scene.volumeMode){
  const progress=(scene.snapshot?.research??scene.research)?.volume??{},units=scene.units??[],stages=volumeProgrammeStages(progress,units,{powerOverride:scene.powerOverride});
  const yard=units.find(u=>u.kind==='missionyard'&&u.hp!==0),finished=(progress.firstDeparture??0)>=1,missionStage=finished?4:Math.max(0,Math.min(4,Math.floor(yard?.missionStage??0))),missionMode=finished?'departed':yard?.process??'not-built';
  const missionTitle=finished?'Экспедиция отправлена':missionMode==='departing'?'Экспедиция отправляется':missionMode==='qualified'?'Готовность подтверждена':missionMode==='qualifying'?'Проверка готовности':missionStage===4?'Сборка завершена':'Первая научная экспедиция';
  const missionDetail=finished?'Запуск подтверждён и сохранён. Продолжай исследовать и развивать аванпост.':missionMode==='qualified'?'Отправление требует твоей команды на площадке.':missionMode==='qualifying'?'Поддерживай питание, воду и целостность базы.':missionMode==='departing'?'Последовательность отправления выполняется.':yard?('Сборка '+missionStage+'/4 · открыть панель площадки для требований'):'Развивай добычу, производство и логистику.';
  return {volume:true,structuralLead:volumeSteelUnlocked(progress),waterLead:progress.testAccess===true||(progress.ironDelivered??0)>=1,copperLead:progress.testAccess===true||(progress.ironDelivered??0)>=1,deepLead:progress.testAccess===true||(progress.wireDelivered??0)>=4&&(progress.mechanismDelivered??0)>=2,catalogue:volumeCatalogueRows(progress.catalogue),depth:progress.depth??0,returned:progress.returnedSurveys??0,gear:createGear(scene.gear),stagesDone:stages.filter(s=>s.done).length,stageCount:stages.length,finished,missionTitle,missionDetail,missionStage,missionMode,goals:stages.map(s=>({title:s.name,description:s.requirements.map(researchLine).join(' • '),done:s.done}))};
 }
 const cave=scene.snapshot?.cave,exp=scene.expedition??{},levels=exp.levels??{},remote=cave?.expeditionSummary;
 const finds=cave?.surfaceFinds??scene.surfaceFinds??[];
 const units=scene.units??[],has=(kind,predicate=()=>true)=>units.some(p=>p.kind===kind&&predicate(p));
 const stage=cave?.expedition?.stage??exp.sample?.stage??'available',gear=createGear(scene.gear);
 const depths=remote?.depths??Object.keys(levels).map(Number),roomClaims=remote?.roomClaims??Object.values(levels).reduce((n,p)=>n+(p.roomEvents?.size??0),0);
 const installed=stage==='installed'||stage==='open',depth=Math.max(1,...depths),modules=cave?.rocketModules??exp.rocketModules??0;
 const research=scene.snapshot?.research??scene.research,next=rocketModuleRecipe(modules),checks=research?researchRequirements(modules,research,units):[];
 return {stage,installed,depth,roomClaims,finds:finds.filter(f=>f.collected).length,sites:finds.length,modules,gear,
  goals:[
   {title:'Защитить аванпост',description:'Рабочая энергосеть и хотя бы одна активная турель',done:has('machine',p=>p.enabled)&&has('turret',p=>p.powered)},
   {title:stage==='open'?'Разработать породу в пещере':'Установить глубинный анализатор',description:stage==='open'?'Добывай сырьё для дальнейшего производства':stage==='delivered'?'J у ядра — применить находку':stage==='carried'?'Вернуться на поверхность с образцом':'Янтарный образец в первом гроте',done:stage==='open'?Object.values(levels).some(p=>p.depleted?.size>0)||roomClaims>0:installed},
   {title:'Обжить более дальние районы',description:`Уникальных находок: ${finds.filter(f=>f.collected).length}/${finds.length}`,done:finds.length>0&&finds.every(f=>f.collected)},
   {title:'Освоить первые глубины',description:`Достигнута глубина ${depth}/${MAX_CAVE_SECTOR} · использовано находок камер: ${roomClaims}`,done:depth>=5},
   {title:'Надёжная энергосеть',description:'Установи резервный накопитель и подай на него питание',done:has('battery')},
   {title:'Автоматизировать снабжение',description:'Перегрузочный узел подаёт выбранный ресурс со склада на конвейер',done:has('feeder')},
   {title:'Усилить защиту',description:'Резонансный глушитель и ремонтный узел работают на материалах экспедиций',done:has('dampener')&&has('repairbay')},
   {title:'Собрать походное снаряжение',description:`Костюм ${gear.suit}/${MAX_GEAR_LEVEL} · резак ${gear.cutter}/${MAX_GEAR_LEVEL} · модернизации на верстаке`,done:gear.suit===MAX_GEAR_LEVEL&&gear.cutter===MAX_GEAR_LEVEL},
   {title:'Углеродные композиты',description:'Добывай графит и биополимер; реактор производит углеродный композит',done:has('fabricator')},
   {title:'Вывоз добычи',description:'Поставь грузовой подъёмник возле природного входа и расширяй глубину линии',done:has('freight')},
   {title:'Промышленная сборка',description:'Собирай проводники, механизмы и платы из переработанных руд',done:has('assembler')},
   {title:'Разведывательный аванпост',description:'Установи мачту разведки в дальнем районе, чтобы открыть карту вокруг неё',done:has('beacon',p=>p.powered)},
   {title:'Геологический привод экстрактора',description:modules>=4?'Открыта модернизация: модуль следует по реальной жиле в пределах кабеля и буфера':'Подтверди четвёртую наземную ступень, чтобы открыть модуль сопровождения жилы',done:modules>=4},
   {title:'Дальняя грузовая сеть',description:modules>=4?'Свяжи терминалы дальше 700 ед. · фактически доставлено '+(research?.surfaceFreight??0)+'/8':'После четвёртой ступени откроются поверхностные грузовые терминалы',done:(research?.surfaceFreight??0)>=8},
   {title:'Наземная технологическая программа',description:`Подтверждено ${modules}/${ROCKET_MODULES}. Ракета — далёкая цель`,done:modules>=ROCKET_MODULES},
   ...(next&&checks.length?[{title:'Следующий этап · '+next.name,description:checks.map(researchLine).join(' • '),done:checks.every(r=>r.done)}]:[]),
  ],nextGear:['suit','cutter'].map(kind=>({kind,...gearRecipe(kind,gear)}))};
}
