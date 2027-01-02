import {VOLUME_MISSION_STAGES,VOLUME_MISSION_QUALIFICATION_MS,VOLUME_MISSION_DEPARTURE_MS,missionStateOf,volumeMissionStageStatus,volumeMissionReadiness} from '../shared/simulation/volume-mission-yard.js';
import {volumeFurnaceTemperature,volumeFurnaceRate,volumeFurnaceCooling,volumeCoolerStatus,VOLUME_COOLANT_CAPACITY} from '../shared/simulation/volume-thermal.js';
import {volumeProgrammeStages,volumeMedbayUnlocked} from '../shared/simulation/volume-programme.js';
import {VOLUME_POWER_RADIUS,volumePowerDistance,volumePowerInRange,volumePowerPlan,volumeBatteryEnergy,volumeBatteryChargeFraction,volumeBatteryMode,VOLUME_BATTERY_ENERGY_KJ,VOLUME_BATTERY_CHARGE_KW,VOLUME_BATTERY_EFFICIENCY,VOLUME_RESERVE_CAPACITY_KW} from '../shared/simulation/volume-power.js';
import {smeltingPlan,smeltingDescription,volumeFurnaceMode,volumeSmeltingSelected,assemblyState,assemblyDescription} from '../shared/simulation/materials.js';
import {REPAIR_AMOUNT,REPAIR_TIME,REPAIR_RANGE,repairStationTarget,repairStationSupply,volumeCoreRepairStatus} from '../shared/simulation/base-services.js';
import {items,footprints,outputs,feederConnection,feederRequest,volumeOutputRouteDetails} from '../shared/simulation/factory.js';
import {resources,capacity,craftLimit,machineResources,recipeFor,resourceKeys,STORAGE_CAPACITY,BUFFER_CAPACITY,totalCargo,freeCapacity,acceptsDeposit} from '../shared/simulation/inventory.js';
import {CORE_HEALTH} from '../shared/simulation/world.js';

// Presentation only: simulation and the authoritative server still control resources.
const categoryNames={
  drill:'Добыча',belt:'Логистика',furnace:'Производство',crate:'Хранение',
  machine:'Энергия',turret:'Оборона',relay:'Штаб',lamp:'Освещение',
  medbay:'Снабжение',repairbay:'Обслуживание',battery:'Энергия',cooler:'Теплоотвод',feeder:'Логистика',assembler:'Производство',freight:'Логистика',missionyard:'Экспедиция',
};
const roles={
  drill:'Автоматическая добыча',belt:'Транспорт',furnace:'Переработка руды',
  crate:'Общее хранилище',machine:'Источник энергии',turret:'Автономная защита',
  relay:'Центр аванпоста',lamp:'Локальный свет',
  medbay:'Восстановление здоровья',repairbay:'Автономный ремонт базы',battery:'Резервное энергоснабжение',cooler:'Замкнутый водяной контур',feeder:'Автоматическая загрузка из склада',assembler:'Сборка компонентов',freight:'Доставка из пещеры',missionyard:'Поэтапная гражданская сборка',
};
export const isInspectableBuilding=p=>Boolean(p&&Object.hasOwn(items,p.kind));
export function buildingProfile(kind){
  const [name,,original]=items[kind]??[kind,0,''];
  const description=kind==='crate'?'Общее хранилище для любых материалов. Принимает груз от конвейеров и вручную.':
    kind==='lamp'?'Автономный кристаллический светильник без топлива. Включается и выключается в панели устройства.':original;
  const size=footprints[kind];
  return {name,description,category:categoryNames[kind]??'Оборудование',
    role:roles[kind]??'Устройство аванпоста',size:size?size.join(' × ')+' кл.':'',hasOutput:outputs.includes(kind)};
}
export function recipeState(kind,quantity,bag={},stock={},volume=false){
  const recipe=recipeFor(kind,volume);
  if(!recipe)return null;
  const batches=Math.max(1,Math.min(999,Math.floor(Number(quantity)||1)));
  const max=craftLimit(kind,bag,volume);
  return {batches,max,count:recipe.yield*batches,owned:stock[kind]??0,canCraft:batches<=max,
    missing:Object.entries(recipe.ingredients).map(([key,amount])=>{
      const need=amount*batches,have=bag[key]??0;
      return {key,need,have,missing:Math.max(0,need-have)};
    })};
}
const clamp=v=>Math.max(0,Math.min(1,Number(v)||0));
// Only queried for the open station. No new logistics rules or background
// pathfinding; the shared transfer graph explains existing cargo behaviour.
export function cargoRouteDiagnostic(source,units){
 const r=volumeOutputRouteDetails(source,units);if(!r)return null;
 const receiver=r.receiver?items[r.receiver]?.[0]??'Приёмник':null,position=r.belts?'Лент до участка: '+r.belts:'Смежный выход',counts='На выходе: '+r.sourceCount+' · в пути: '+r.transitCount;
 const faults=r.rows.filter(row=>row.status==='receiver'||row.status==='full').map(row=>`${resources[row.key]}: ${row.status==='full'?'нет места':'не принимает'}`);
 let title,detail,tone='warning';
 switch(r.status){
  case 'gap':title='Разрыв грузовой линии';detail=position+' · Поставь следующий конвейер или приёмник. Можно забирать вручную.';tone=r.sourceCount||r.transitCount?'warning':'neutral';break;
  case 'direction':title='Неверное направление ленты';detail=position+' · Поверни корпус ленты так, чтобы она принимала груз с предыдущей клетки.';break;
  case 'loop':title='Замкнутая линия';detail=position+' · Направь один из выходов на приёмник.';break;
  case 'unpowered':title='На линии нет питания';detail=source.powered?position+' · Проверь питание следующего участка.':'Эта установка не получает питание.';break;
  case 'empty':title='Линия подключена, груза нет';detail=receiver+' · лент: '+r.belts+' · Ожидается выход материала.';tone='neutral';break;
  case 'connected':title='Приёмник готов к грузу';detail=receiver+' · лент: '+r.belts+' · Занятая лента не означает поломку.';tone='positive';break;
  case 'returning':title='Возврат в исходный склад';detail=resources[r.returning]+' · Автодозатор вернёт неподходящий материал.';tone='neutral';break;
  case 'partial':title='Часть материалов заблокирована';detail=receiver+' · лент: '+r.belts+' · '+faults.join(' · ');break;
  case 'full':title='Приёмник заполнен';detail=receiver+' · лент: '+r.belts+' · '+faults.join(' · ')+' · Освободи буфер.';break;
  case 'receiver':title='Приёмник не принимает груз';detail=receiver+' · лент: '+r.belts+(faults.length?' · '+faults.join(' · '):' · Нет подходящих выходных материалов.')+' · Измени получателя или забери груз.';break;
  default:title='Груз заблокирован';detail=receiver+' · '+faults.join(' · ');
 }
 const directCertification=['furnace','assembler'].includes(source.kind)&&r.receiver==='crate'&&r.belts===0;
 if(directCertification){detail+=' · Прямой склад принимает груз, но для зачёта производственной доставки нужна хотя бы одна лента.';if(tone==='positive')tone='warning';}
 return {...r,title,detail:detail+' · '+counts,tone};
}
// Explain the *same* local allocation used by authority. Never offer a
// fictional global grid or count separate sources as one large generator.
export function volumeConsumerPowerDiagnostic(p,units,plan,override=false){
 if(!p?.volumeGrid||['machine','lamp','battery'].includes(p.kind)||!units.includes(p))return null;
 const demand=plan?.assignments.get(p)?.demand;
 if(override)return {status:'override',tone:'neutral',title:'Тестовое питание',detail:'Настоящее местное питание не проверено; испытания требуют обычной сети.'};
 if(!plan)return null;
 const allocation=plan.assignments.get(p);if(!allocation)return null;
 const kw=Number.isFinite(demand)?`${demand} кВт`:'мощность';
 if(allocation.state==='off')return {status:'off',tone:'neutral',title:'Отключено',detail:p.hp<=0?'Сначала восстанови корпус.':'Включи устройство в панели.'};
 if(allocation.powered!==Boolean(p.powered))return {status:'sync',tone:'neutral',title:'Состояние обновляется',detail:'Дождись следующего состояния сети.'};
 if(allocation.state==='no-grid'){
  const core=units.some(u=>u.volumeGrid&&u.kind==='relay'&&u.hp>0&&u.enabled);
  return {status:core?'no-source':'no-core',tone:'warning',title:core?'Нет активного источника':'Нет активного ядра',detail:core?`Нужно ${kw}. Включи генератор или заряженный резерв.`:`Нужно ${kw}. Восстанови и включи центр аванпоста.`};
 }
 if(allocation.state==='out-of-range'){
  const nearest=plan.sources.reduce((d,s)=>Math.min(d,volumePowerDistance(p,s.unit)),Infinity);
  return {status:'range',tone:'warning',title:'Вне поля питания',detail:`Нужно ${kw}. Ближайший активный источник: ${Number.isFinite(nearest)?Math.ceil(nearest)+' м':'не найден'}; радиус поля ${VOLUME_POWER_RADIUS} м.`};
 }
 if(allocation.state==='capacity'){
  const available=plan.sources.filter(s=>volumePowerInRange(p,s.unit)),max=available.reduce((m,s)=>Math.max(m,s.capacity-s.used),0);
  return {status:'capacity',tone:'warning',title:'Не хватает мощности в поле',detail:`Нужно ${kw}; свободно у одного источника не более ${Math.max(0,Math.floor(max*10)/10)} кВт. Разгрузи поле или добавь источник рядом.`};
 }
 if(allocation.state==='powered'&&allocation.source){const source=plan.sources.find(s=>s.unit===allocation.source),distance=Math.round(volumePowerDistance(p,allocation.source));return {status:'powered',tone:'positive',title:`${kw} зарезервировано`,detail:`${source?.reserve?'Резерв':'Генератор'} · ${distance} м · его нагрузка ${Math.round((source?.used??0)*10)/10}/${Math.round((source?.capacity??0)*10)/10} кВт.`};}
 return null;
}
export function coreRepairDiagnostic(core,units,options={}){
 const status=volumeCoreRepairStatus(core,units,options);
 const title=!status.nearby?'Нет ремонта ядра':!status.powered?'Ремонт ядра без питания':!status.loaded?'Ремонт ядра без запаса':status.cycles===1?'Последний цикл ремонта':'Ремонт ядра обеспечен';
 const detail=`Узлы в ${REPAIR_RANGE} м: ${status.nearby} · с питанием: ${status.powered} · заряжено: ${status.loaded} · циклов: ${status.cycles}.`;
 return {...status,title,detail,warning:status.cycles<=1};
}
export function coreRepairNotice(units,coreHealth,programme,{phase,exposure=0,powerOverride=false}={}){
 if(!volumeMedbayUnlocked(programme)||!Number.isFinite(coreHealth)||coreHealth<=0||coreHealth>=CORE_HEALTH&&phase!=='wave'&&exposure<75)return '';
 const core=units.find(u=>u.kind==='relay'&&u.hp>0);if(!core)return '';
 const d=coreRepairDiagnostic(core,units,{powerOverride});return d.warning?d.title:'';
}
export function buildingStatus(p,{coreHealth,health=100,units=[],online,powerOverride,phase,volumeProgramme=null,volumeHaul=null}={}){
  const connected=Boolean(p.powered),switched=Boolean(p.enabled);
  const local=p.kind==='machine'||p.kind==='lamp',plan=p.volumeGrid&&!powerOverride&&units.includes(p)?volumePowerPlan(units):null,allocation=plan?.assignments.get(p);
  const overloaded=allocation?.state==='capacity',batteryState=p.volumeGrid&&p.kind==='battery'?volumeBatteryMode(p):null;
  const powerText=!switched?'Отключено':batteryState?({charging:'Заряд',discharging:'Отдача',full:'Готов',ready:'Готов',empty:'Ожидание',isolated:'Изолирован',override:'Тест'}[batteryState.mode]??'Ожидание'):!connected?(overloaded?'Не хватает мощности':'Нет питания'):local?'Автономно':'В сети';
  const powerTone=!switched?'offline':!connected?'warning':'positive';
  const powerState=!switched?'Выключено вручную':batteryState?({charging:'Только свободная мощность генератора в поле',discharging:'Питает подключённые устройства из запаса',full:'Номинальный запас накоплен',ready:'Ожидает дефицита сети',empty:'Ожидает свободной мощности',isolated:'Нужен активный центр аванпоста',override:'Тест не меняет запас'}[batteryState.mode]??'Резерв ожидает'):!connected?(overloaded?'Недостаточно '+allocation.demand+' кВт свободной мощности · добавь генератор в поле':'Нужен работающий генератор поблизости и активное ядро'):local?'Не требует питания сети':allocation?.demand?'Зарезервировано '+allocation.demand+' кВт':'Получает питание';
  const hpMax=p.kind==='relay'?CORE_HEALTH:(p.maxHp??100);
  const hp=Math.max(0,Math.min(hpMax,p.kind==='relay'?(coreHealth??p.hp??hpMax):(p.hp??hpMax)));
  const cargo=totalCargo(p),resourceList=machineResources(p),sharedCargo=p.kind==='crate'||p.kind==='drill'||['belt','feeder'].includes(p.kind);
  const cargoCapacity=sharedCargo?(p.kind==='crate'?STORAGE_CAPACITY:p.kind==='drill'?BUFFER_CAPACITY:1):resourceList.reduce((n,k)=>n+capacity(p,k),0);
  let title=powerText,detail=powerState,progress=null,progressLabel='';
  switch(p.kind){
    case 'drill':
      {detail='Реальный слой под буром · '+(p.filter&&p.filter!=='auto'?(resources[p.filter]??p.filter):'авто')+' · цикл 4 с';if(connected)title=cargo>0?'Ожидает вывода груза':p.process?'Добыча: '+(resources[p.process]??p.process):'Доступная порода не найдена';progress=clamp(p.elapsed/4000);progressLabel='Цикл добычи';break;}
    case 'furnace':
      {const plan=smeltingPlan(p),job=plan.running,selected=volumeFurnaceMode(p)==='auto'?null:volumeSmeltingSelected(p)[0];detail=smeltingDescription(job??selected);
      if(p.volumeGrid&&(p.stone||p.sulfur))detail+=' · Отвод породы '+((p.stone??0)+(p.sulfur??0));
      if(connected){title=job?job.name:plan.blocked?'Выход заполнен':p.volumeGrid&&(p.stone||p.sulfur)?'Отвод породы':'Ожидает сырьё';}
      if(p.volumeGrid){const rate=volumeFurnaceRate(p),air=volumeFurnaceCooling(units,p);detail+=' · Корпус '+Math.round(volumeFurnaceTemperature(p))+'°C · теплоотвод '+Math.round(air.relative*100)+'%'+(rate<1?' · темп '+Math.round(rate*100)+'%':'')+(air.assisted?.extra>0?' · Радиатор +'+air.assisted.transfer.toFixed(1).replace('.',',')+' кВт':air.relative<.8?' · Освободи вентиляцию':'');if(connected&&job&&rate<1)title=rate<=0?'Пауза охлаждения':'Ограничение теплоотводом';}
      progress=clamp((p.elapsed??0)/(job?.ms??3000));progressLabel='Цикл переработки';}
      break;
    case 'repairbay': {
      const target=repairStationTarget(p,units,{coreHealth});
      detail='1 реголит или 3 камня'+' → до +'+REPAIR_AMOUNT+' HP · радиус '+REPAIR_RANGE+' · цикл 5 с';
      if(connected)title=!repairStationSupply(p)?'Загрузите минеральный запас':target?'Ремонт: '+items[target.kind]?.[0]:'Все объекты рядом исправны';
      progress=clamp(p.elapsed/REPAIR_TIME);progressLabel='Цикл ремонта';break;
    }
    case 'freight':
      {const h=volumeHaul;detail=h?'Кабель '+Math.round(h.length)+' м · буфер '+cargo+'/8':'Проложи кабель к фактической нижней площадке';if(connected)title=h?({'trace':'Прокладка кабеля','upper':'Капсула вверху','down':'Капсула спускается','lower':'Капсула внизу','up':'Капсула поднимается'}[h.mode]??'Ожидает'):'Ожидает кабель';progress=h?.length&&['up','down'].includes(h.mode)?clamp(h.mode==='up'?1-h.distance/h.length:h.distance/h.length):null;progressLabel='Физический рейс';break;}
    case 'missionyard': {
      const yard=missionStateOf(p),status=volumeMissionStageStatus(yard,p,connected&&!powerOverride),n=VOLUME_MISSION_STAGES.length;
      const readiness=volumeMissionReadiness({programme:volumeProgramme,units,phase,coreHealth,powerOverride},p);
      title=yard.mode==='departed'?'Экспедиция отправлена':yard.mode==='departing'?'Отправление':yard.mode==='qualified'?'Площадка прошла проверку':yard.mode==='qualifying'?(readiness.ok?'Проверка готовности':'Проверка ждёт устойчивую базу'):status.assembled?'Сборка завершена':yard.mode==='working'?(connected&&!powerOverride?'Сборка: '+status.recipe.name:'Сборка приостановлена'):status.ready?'Готово: '+status.recipe.name:!connected?'Нет питания':'Ожидает партии материалов';
      detail='36 кВт · готово '+yard.stage+'/'+n+(status.recipe?' · '+status.recipe.name:' · гражданская экспедиция');progress=status.recipe?clamp(yard.elapsed/status.recipe.work):yard.mode==='qualifying'?clamp(yard.elapsed/VOLUME_MISSION_QUALIFICATION_MS):yard.mode==='departing'?clamp(yard.elapsed/VOLUME_MISSION_DEPARTURE_MS):1;progressLabel=yard.mode==='qualifying'?'Проверка готовности':yard.mode==='departing'?'Отправление':'Текущий этап';break;
    }
    case 'assembler': {
      const state=assemblyState(p),recipe=state.recipe;
      detail=recipe?(p.volumeGrid?'14 кВт · ':'')+assemblyDescription(recipe):'Выберите операцию';
      if(connected)title=state.full?'Выход заполнен':state.missing.length?'Нужны материалы: '+state.missing.map(m=>resources[m.key]+' ×'+m.count).join(', '):recipe?.name??'Выберите операцию';
      progress=recipe?clamp((p.elapsed??0)/recipe.ms):null;progressLabel='Цикл сборки';break;
    }
    case 'cooler': {
      const r=volumeCoolerStatus(units,p),n=r.water;title=({off:'Контур отключён','no-furnace':'Нет соседней плавильни',paired:'Плавильня уже подключена',dry:'Нужны 4 порции воды','no-power':'Нет питания',blocked:'Радиатор перекрыт',warming:'Размораживание и прогрев',overheat:'Защита от перегрева воды',standby:'Ожидает нагрева',cooling:'Отводит тепло'})[r.mode];
      detail='Замкнутый контур · резерв 8 кВт · просвет радиатора '+Math.round(r.open*100)+'%'+(r.target?' · Плавильня '+Math.round(volumeFurnaceTemperature(r.target))+'°C':' · Поставь вплотную к корпусу')+(r.water===4?' · Вода '+Math.round(r.temperature)+'°C':'')+(r.transfer>0?' · отвод '+r.transfer.toFixed(1).replace('.',',')+' кВт':'')+' · вода не расходуется';
      if(Number.isFinite(volumeProgramme?.coolingDisplayMs)&&volumeProgramme.coolingVerified!==1)detail+=' · Проверка этапа: '+(volumeProgramme.coolingDisplayMs/1000).toFixed(1).replace('.',',')+' / 10 с';
      progress=clamp(n/VOLUME_COOLANT_CAPACITY);progressLabel='Теплоноситель '+n+' / '+VOLUME_COOLANT_CAPACITY;break;
    }
    case 'battery': {
      if(p.volumeGrid){const energy=volumeBatteryEnergy(p),{mode,rate}=volumeBatteryMode(p),fmt=n=>n.toFixed(2).replace('.',','),stored=fmt(energy/3600);
       detail='Ёмкость 4 кВт·ч · заряд до '+VOLUME_BATTERY_CHARGE_KW+' кВт · отдача до '+VOLUME_RESERVE_CAPACITY_KW+' кВт · КПД '+Math.round(VOLUME_BATTERY_EFFICIENCY*100)+'%';
       title=!switched?'Резерв отключён':powerOverride?'Тестовый режим · заряд не меняется':mode==='charging'?'Заряд '+Math.round(rate)+' кВт':mode==='discharging'?'Отдаёт '+Math.round(rate)+' кВт · запас ≈ '+Math.floor(energy/Math.max(1,rate))+' с':mode==='full'?'Накопитель заряжен':mode==='isolated'?'Изолирован · нужен активный центр':mode==='ready'?'Готов к резерву':'Ожидает свободную мощность';
       progress=volumeBatteryChargeFraction(p);progressLabel='Запас энергии '+stored+' / 4,00 кВт·ч';break;
      }
    }
    case 'medbay':
      detail=(p.volumeGrid?'3 кВт · ':'')+'1 волокно → лечение +40 HP или биогель +25 HP · заряд 4,5 с';
      if(connected){title=!p.fiber?'Нужны волокна':p.elapsed>=4500?'Готова к лечению':'Заряд медстанции';}
      progress=clamp(p.elapsed/4500);progressLabel='Заряд';
      break;
    case 'feeder':{
      const {source,destination,arrivalDir}=feederConnection(p,units),automatic=p.volumeGrid&&p.filter==='auto',request=feederRequest(p,source,destination),key=resourceList.find(k=>p[k]>0)??request;
      detail=automatic?'Локальный запрос · только соседняя печь, мастерская или площадка · склад за дозатором':'Автозагрузка · фильтр: '+(resources[p.filter]??'Руда')+' · склад со стороны входа';
      if(connected)title=cargo?(!destination?'Подключите выход конвейером':!destination.powered?'Выход без питания':!(destination.kind==='belt'?(destination.inDir??destination.dir)===arrivalDir:acceptsDeposit(destination,key))||!freeCapacity(destination,key)?'Выход заполнен или не принимает груз':'Выдача материала'):source?.kind!=='crate'?'Нужен склад за дозатором':!source.powered?'Склад без питания':automatic?(!['furnace','assembler','missionyard'].includes(destination?.kind)?'Нужен соседний получатель':!destination.powered?'Получатель без питания':request?'Запрошено: '+resources[request]:'Буфер готов или ждёт материалы'):!(source[p.filter]>0)?'Ожидает выбранный материал':'Загрузка из склада';
      progress=clamp(p.elapsed/900);progressLabel='Цикл загрузки';break;
    }
    case 'belt':
      detail='Буфер: '+cargo+' / 1 · цикл 0,9 с';
      if(connected)title=cargo?'Перенос груза':'Ожидает груз';
      progress=clamp(p.elapsed/900);progressLabel='Цикл передачи';
      break;
    case 'crate':
      title='Запасы аванпоста';detail='Общая ёмкость: '+cargo+' / '+STORAGE_CAPACITY+' ед.';
      progress=clamp(cargo/STORAGE_CAPACITY);progressLabel='Заполненность';
      break;
    case 'machine': {
      title=connected?(online?'Энергосеть активна':'Генератор готов'):'Генератор отключён';
      const n=units.filter(u=>u.powered).length;
      detail=powerOverride?'Принудительное питание включено':online?'Устройств в сети: '+n+' / '+units.length:
        'Для питания базы нужны включённые генератор и ядро';
      if(p.volumeGrid&&!powerOverride){const source=plan?.sources.find(s=>s.unit===p),local=units.filter(u=>u!==p&&u.powered&&volumePowerInRange(p,u)).length;detail='Поле питания '+VOLUME_POWER_RADIUS+' м · '+(source&&online?Math.round(source.used*10)/10+'/'+source.capacity+' кВт · '+source.consumers+' устройств'+(source.charging?' · заряд '+Math.round(source.charging)+' кВт':'')+(source.unserved?' · без мощности '+source.unserved:''):online?local+' устройств в поле':'требуется активное ядро');if(source){progress=clamp(source.used/source.capacity);progressLabel='Номинальная мощность '+Math.round(source.used*10)/10+' / '+source.capacity+' кВт';if(source.unserved)title='Перегрузка поля питания';}}
      break;
    }
    case 'turret':
      title=connected?'Охрана периметра':powerText;
      detail='Автоматический огонь · радиус 300 ед.';
      break;
    case 'relay':
      title='Управление аванпостом';
      {const stages=volumeProgrammeStages(volumeProgramme,units,{powerOverride}),done=stages.filter(s=>s.done).length;detail='Подтверждённые полевые испытания · '+done+' / '+stages.length;if(p.volumeGrid&&volumeMedbayUnlocked(volumeProgramme)){const d=coreRepairDiagnostic(p,units,{powerOverride});detail+=' · '+d.title+'. '+d.detail;}progress=clamp(done/stages.length);progressLabel='Готовность аванпоста';break;}
    case 'lamp':
      title=connected?'Местность освещена':'Свет отключён';detail='Кристаллический свет · без топлива';
      break;
    default:
      if(cargoCapacity){detail='Буфер: '+cargo+' / '+cargoCapacity;progress=clamp(cargo/cargoCapacity);progressLabel='Заполненность';}
  }
  return {connected,switched,powerText,powerTone,powerState,powerDiagnostic:volumeConsumerPowerDiagnostic(p,units,plan,powerOverride),hp,hpMax,healthFraction:clamp(hp/hpMax),
    title,detail,progress,progressLabel,cargo,cargoCapacity,sharedCargo,resourceList,
    healAmount:Math.max(0,Math.min(40,100-health)),
    canHeal:p.kind==='medbay'&&connected&&health<100&&p.fiber>0&&p.elapsed>=4500,
    canPack:p.kind==='medbay'&&connected&&p.fiber>0&&p.elapsed>=4500};
}
