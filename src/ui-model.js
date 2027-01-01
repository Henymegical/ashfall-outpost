import {VOLUME_MISSION_STAGES,VOLUME_MISSION_QUALIFICATION_MS,VOLUME_MISSION_DEPARTURE_MS,missionStateOf,volumeMissionStageStatus,volumeMissionReadiness} from '../shared/simulation/volume-mission-yard.js';
import {volumeFurnaceTemperature,volumeFurnaceRate,volumeFurnaceCooling,volumeCoolerStatus,VOLUME_COOLANT_CAPACITY} from '../shared/simulation/volume-thermal.js';
import {volumeProgrammeStages} from '../shared/simulation/volume-programme.js';
import {VOLUME_POWER_RADIUS,volumePowerInRange,volumePowerPlan,volumeBatteryEnergy,volumeBatteryChargeFraction,volumeBatteryMode,VOLUME_BATTERY_ENERGY_KJ,VOLUME_BATTERY_CHARGE_KW,VOLUME_BATTERY_EFFICIENCY,VOLUME_RESERVE_CAPACITY_KW} from '../shared/simulation/volume-power.js';
import {DOCK_BUFFER,DOCK_CHARGE_MS,dockKey,activeDockCarrier} from '../shared/simulation/surface-transport.js';
import {surfaceOreName,surfaceRawMaterials} from '../shared/simulation/surface-geology.js';
import {freightReach,freightDuration,freightCargoDescription} from '../shared/simulation/freight.js';
import {smeltingPlan,smeltingDescription,assemblyState,assemblyDescription} from '../shared/simulation/materials.js';
import {RESERVE_CAPACITY,DAMPENER_RANGE,DAMPENER_INTERVAL,hasGenerator,reserveTime} from '../shared/simulation/base-energy.js';
import {REPAIR_AMOUNT,REPAIR_TIME,REPAIR_RANGE,repairStationTarget,repairStationSupply,ROCKET_MODULES} from '../shared/simulation/base-services.js';
import {items,footprints,outputs,feederConnection,feederRequest} from '../shared/simulation/factory.js';
import {resources,capacity,craftLimit,machineResources,recipeFor,resourceKeys,STORAGE_CAPACITY,BUFFER_CAPACITY,totalCargo,freeCapacity,acceptsDeposit} from '../shared/simulation/inventory.js';
import {INTERACT_RANGE} from '../shared/simulation/actions.js';
import {CORE_HEALTH,distanceToProp} from '../shared/simulation/world.js';

// Presentation only: simulation and the authoritative server still control resources.
const categoryNames={
  drill:'Добыча',belt:'Логистика',furnace:'Производство',crate:'Хранение',
  machine:'Энергия',turret:'Оборона',relay:'Штаб',lamp:'Освещение',
  synth:'Производство',medbay:'Снабжение',repairbay:'Обслуживание',battery:'Энергия',cooler:'Теплоотвод',dampener:'Оборона',feeder:'Логистика',workbench:'Исследования',fabricator:'Производство',beacon:'Разведка',assembler:'Производство',freight:'Логистика',caveprobe:'Подземное освоение',dock:'Логистика',missionyard:'Экспедиция',
};
const roles={
  drill:'Автоматическая добыча',belt:'Транспорт',furnace:'Переработка руды',
  crate:'Общее хранилище',machine:'Источник энергии',turret:'Автономная защита',
  relay:'Центр аванпоста',lamp:'Локальный свет',
  synth:'Резонансный сплав',medbay:'Восстановление здоровья',repairbay:'Автономный ремонт базы',battery:'Резервное энергоснабжение',cooler:'Замкнутый водяной контур',dampener:'Подавление фауны',feeder:'Автоматическая загрузка из склада',workbench:'Персональные модернизации',fabricator:'Углеродный композит',beacon:'Удалённая картография',assembler:'Сборка компонентов',freight:'Доставка из пещеры',caveprobe:'Подземная добыча',dock:'Грузовая магистраль поверхности',missionyard:'Поэтапная гражданская сборка',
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
export function inspectionTarget(position,units=[],hovered=null,range=INTERACT_RANGE){
  if(!position)return null;
  const eligible=p=>isInspectableBuilding(p)&&distanceToProp(position,p)<=range;
  if(hovered&&units.includes(hovered)&&eligible(hovered))return hovered;
  let nearest=null,best=Infinity;
  for(const p of units){
    if(!eligible(p))continue;
    const d=Math.hypot(position.x-p.x-p.w/2,position.y-p.y-p.h/2);
    if(d<best){best=d;nearest=p;}
  }
  return nearest;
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
export function buildingStatus(p,{coreHealth,scanner,health=100,rocketModules,sampleStage,units=[],online,powerOverride,phase,surfaceTransport=null,volumeProgramme=null,volumeHaul=null}={}){
  const connected=Boolean(p.powered),switched=Boolean(p.enabled);
  const local=p.kind==='machine'||p.kind==='lamp',plan=p.volumeGrid&&!powerOverride&&units.includes(p)?volumePowerPlan(units):null,allocation=plan?.assignments.get(p);
  const overloaded=allocation?.state==='capacity',batteryState=p.volumeGrid&&p.kind==='battery'?volumeBatteryMode(p):null;
  const powerText=!switched?'Отключено':batteryState?({charging:'Заряд',discharging:'Отдача',full:'Готов',ready:'Готов',empty:'Ожидание',isolated:'Изолирован',override:'Тест'}[batteryState.mode]??'Ожидание'):!connected?(overloaded?'Не хватает мощности':'Нет питания'):local?'Автономно':'В сети';
  const powerTone=!switched?'offline':!connected?'warning':'positive';
  const powerState=!switched?'Выключено вручную':batteryState?({charging:'Только свободная мощность генератора в поле',discharging:'Питает подключённые устройства из запаса',full:'Номинальный запас накоплен',ready:'Ожидает дефицита сети',empty:'Ожидает свободной мощности',isolated:'Нужен активный центр аванпоста',override:'Тест не меняет запас'}[batteryState.mode]??'Резерв ожидает'):!connected?(overloaded?'Недостаточно '+allocation.demand+' кВт свободной мощности · добавь генератор в поле':p.volumeGrid?'Нужен работающий генератор поблизости и активное ядро':'Требуется питание сети'):local?'Не требует питания сети':allocation?.demand?'Зарезервировано '+allocation.demand+' кВт':'Получает питание';
  const hpMax=p.kind==='relay'?CORE_HEALTH:(p.maxHp??100);
  const hp=Math.max(0,Math.min(hpMax,p.kind==='relay'?(coreHealth??p.hp??hpMax):(p.hp??hpMax)));
  const cargo=totalCargo(p),resourceList=machineResources(p),sharedCargo=p.kind==='crate'||p.kind==='drill'||p.kind==='dock'||['belt','feeder'].includes(p.kind);
  const cargoCapacity=sharedCargo?(p.kind==='crate'?STORAGE_CAPACITY:p.kind==='drill'?BUFFER_CAPACITY:p.kind==='dock'?DOCK_BUFFER:1):resourceList.reduce((n,k)=>n+capacity(p,k),0);
  let title=powerText,detail=powerState,progress=null,progressLabel='';
  switch(p.kind){
    case 'dock':{
      const carrier=activeDockCarrier(surfaceTransport,p),dest=units.find(d=>d.kind==='dock'&&dockKey(d)===p.routeTo&&d.hp>0);
      if(carrier){
        const status={outbound:'Груз в пути',returning:'Возвращается капсула','waiting-power':'Ожидает питание получателя','waiting-buffer':'Получатель заполнен',stranded:'Капсула ожидает возвращения груза'};
        title=status[carrier.status]??'Капсула в рейсе';
        const receiver=units.find(d=>d.kind==='dock'&&dockKey(d)===(carrier.returning?carrier.source:carrier.target)),from=units.find(d=>d.kind==='dock'&&dockKey(d)===(carrier.returning?carrier.target:carrier.source));
        const remain=receiver?Math.hypot(receiver.x+receiver.w/2-carrier.x,receiver.y+receiver.h/2-carrier.y):null;
        const total=receiver&&from?Math.hypot(receiver.x-from.x,receiver.y-from.y):0;
        detail=(carrier.count?(resources[carrier.resource]??'Сырьё')+' ×'+carrier.count:'Пустая капсула')+(remain!==null?' · осталось '+Math.round(remain)+' ед.':' · станция недоступна');
        progress=remain!==null&&total>0?clamp(1-remain/total):null;progressLabel='Физический маршрут';
      }else if(p.routeTo){
        detail='Отправка '+(resources[p.filter]??'материала')+(dest?' · '+Math.round(Math.hypot(p.x-dest.x,p.y-dest.y))+' ед.':' · получатель недоступен');
        if(connected)title=!dest?'Нет получателя':p.elapsed<DOCK_CHARGE_MS?'Зарядка капсулы':(p[p.filter]??0)>0?'Готов к отправке':'Ожидает сырьё';
        progress=clamp((p.elapsed??0)/DOCK_CHARGE_MS);progressLabel='Зарядка';
      }else{
        detail='Приём груза · автоматический выход на соседнюю клетку';
        if(connected)title='Приёмный терминал';progress=clamp(cargo/DOCK_BUFFER);progressLabel='Общий буфер';
      }
      break;
    }
    case 'drill':
      if(p.volumeGrid){detail='Реальный слой под буром · '+(p.filter&&p.filter!=='auto'?(resources[p.filter]??p.filter):'авто')+' · цикл 4 с';if(connected)title=cargo>0?'Ожидает вывода груза':p.process?'Добыча: '+(resources[p.process]??p.process):'Доступная порода не найдена';progress=clamp(p.elapsed/4000);progressLabel='Цикл добычи';break;}
      detail=(p.deposit?surfaceOreName(p.deposit)+' · ':surfaceRawMaterials.includes(p.filter)?'Выбран: '+surfaceOreName({material:p.filter})+' · ':'')+'Запас жилы: '+(p.deposit?.reserve??0)+' · цикл 4 с';
      if(connected){title=cargo>=BUFFER_CAPACITY?'Выход заполнен':!(p.deposit?.reserve>0)?(surfaceRawMaterials.includes(p.filter)?'Нет выбранного сырья':'Залежь истощена'):'Добыча: '+surfaceOreName(p.deposit);}
      progress=clamp(p.elapsed/4000);progressLabel='Цикл добычи';
      break;
    case 'furnace':
      {const plan=smeltingPlan(p),job=plan.running;detail=smeltingDescription(job);
      if(p.volumeGrid&&(p.stone||p.sulfur))detail+=' · Отвод породы '+((p.stone??0)+(p.sulfur??0));
      if(connected){title=job?job.name:plan.blocked?'Выход заполнен':p.volumeGrid&&(p.stone||p.sulfur)?'Отвод породы':'Ожидает сырьё';}
      if(p.volumeGrid){const rate=volumeFurnaceRate(p),air=volumeFurnaceCooling(units,p);detail+=' · Корпус '+Math.round(volumeFurnaceTemperature(p))+'°C · теплоотвод '+Math.round(air.relative*100)+'%'+(rate<1?' · темп '+Math.round(rate*100)+'%':'')+(air.assisted?.extra>0?' · Радиатор +'+air.assisted.transfer.toFixed(1).replace('.',',')+' кВт':air.relative<.8?' · Освободи вентиляцию':'');if(connected&&job&&rate<1)title=rate<=0?'Пауза охлаждения':'Ограничение теплоотводом';}
      progress=clamp((p.elapsed??0)/(job?.ms??3000));progressLabel='Цикл переработки';}
      break;
    case 'synth':
      detail='2 стеклокерамики + 1 кварц → 1 силикатный композит · 5 с';
      if(connected){title=(p.alloy??0)>=(capacity(p,'alloy')||BUFFER_CAPACITY)?'Выход заполнен':p.metal>=2&&p.crystal>=1?'Синтез композита':'Ожидает материалы';}
      progress=clamp(p.elapsed/5000);progressLabel='Цикл синтеза';
      break;
    case 'repairbay': {
      const target=repairStationTarget(p,units,{coreHealth});
      detail=(p.volumeGrid?'1 реголит или 3 камня':'1 руда')+' → до +'+REPAIR_AMOUNT+' HP · радиус '+REPAIR_RANGE+' · цикл 5 с';
      if(connected)title=!repairStationSupply(p)?'Загрузите минеральный запас':target?'Ремонт: '+items[target.kind]?.[0]:'Все объекты рядом исправны';
      progress=clamp(p.elapsed/REPAIR_TIME);progressLabel='Цикл ремонта';break;
    }
    case 'fabricator':
      detail='1 графит + 2 биополимера + 1 композит → 1 углеродный композит · 8 с';
      if(connected)title=p.matrix>=BUFFER_CAPACITY?'Выход заполнен':p.resonite>=1&&p.membrane>=2&&p.alloy>=1?'Формирование биоматрицы':'Ожидает материалы';
      progress=clamp(p.elapsed/8000);progressLabel='Цикл формования';break;
    case 'freight':
      if(p.volumeGrid){const h=volumeHaul;detail=h?'Кабель '+Math.round(h.length)+' м · буфер '+cargo+'/8':'Проложи кабель к фактической нижней площадке';if(connected)title=h?({'trace':'Прокладка кабеля','upper':'Капсула вверху','down':'Капсула спускается','lower':'Капсула внизу','up':'Капсула поднимается'}[h.mode]??'Ожидает'):'Ожидает кабель';progress=h?.length&&['up','down'].includes(h.mode)?clamp(h.mode==='up'?1-h.distance/h.length:h.distance/h.length):null;progressLabel='Физический рейс';break;}
      detail='Глубина линии 1–'+freightReach(p)+' · '+freightCargoDescription(p);
      if(connected)title=p.freightCount>0?'Груз поднимается':'Ожидает загрузку';
      progress=p.freightCount>0?clamp((p.elapsed??0)/freightDuration(p.freightDepth)):0;progressLabel='Подъём груза';break;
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
    case 'beacon':
      detail='Разведка вокруг мачты · радиус 9 клеток карты · питание сети';
      if(connected)title='Район отображается на карте';break;
    case 'workbench':
      detail='Три уровня костюма и резака · модернизации остаются с исследователем';
      if(connected)title=['installed','open'].includes(sampleStage)?'Мастерская готова':'Нужен установленный анализатор';break;
    case 'cooler': {
      const r=volumeCoolerStatus(units,p),n=r.water;title=({off:'Контур отключён','no-furnace':'Нет соседней плавильни',paired:'Плавильня уже подключена',dry:'Нужны 4 порции воды','no-power':'Нет питания',blocked:'Радиатор перекрыт',warming:'Размораживание и прогрев',overheat:'Защита от перегрева воды',standby:'Ожидает нагрева',cooling:'Отводит тепло'})[r.mode];
      detail='Замкнутый контур · резерв 8 кВт · просвет радиатора '+Math.round(r.open*100)+'%'+(r.target?' · Плавильня '+Math.round(volumeFurnaceTemperature(r.target))+'°C':' · Поставь вплотную к корпусу')+(r.water===4?' · Вода '+Math.round(r.temperature)+'°C':'')+(r.transfer>0?' · отвод '+r.transfer.toFixed(1).replace('.',',')+' кВт':'')+' · вода не расходуется';
      progress=clamp(n/VOLUME_COOLANT_CAPACITY);progressLabel='Теплоноситель '+n+' / '+VOLUME_COOLANT_CAPACITY;break;
    }
    case 'battery': {
      if(p.volumeGrid){const energy=volumeBatteryEnergy(p),{mode,rate}=volumeBatteryMode(p),fmt=n=>n.toFixed(2).replace('.',','),stored=fmt(energy/3600);
       detail='Ёмкость 4 кВт·ч · заряд до '+VOLUME_BATTERY_CHARGE_KW+' кВт · отдача до '+VOLUME_RESERVE_CAPACITY_KW+' кВт · КПД '+Math.round(VOLUME_BATTERY_EFFICIENCY*100)+'%';
       title=!switched?'Резерв отключён':powerOverride?'Тестовый режим · заряд не меняется':mode==='charging'?'Заряд '+Math.round(rate)+' кВт':mode==='discharging'?'Отдаёт '+Math.round(rate)+' кВт · запас ≈ '+Math.floor(energy/Math.max(1,rate))+' с':mode==='full'?'Накопитель заряжен':mode==='isolated'?'Изолирован · нужен активный центр':mode==='ready'?'Готов к резерву':'Ожидает свободную мощность';
       progress=volumeBatteryChargeFraction(p);progressLabel='Запас энергии '+stored+' / 4,00 кВт·ч';break;
      }
      const charge=Math.max(0,Math.min(RESERVE_CAPACITY,p.elapsed??0));
      detail='Запас '+Math.ceil(charge/1000)+' / 45 с · генератор заряжает накопитель';
      title=!switched?'Резерв отключён':hasGenerator(units)?charge>=RESERVE_CAPACITY?'Накопитель заряжен':'Накопление энергии':charge>0&&connected?'Сеть питается от резерва':'Резерв пуст';
      progress=clamp(charge/RESERVE_CAPACITY);progressLabel='Запас энергии';break;
    }
    case 'dampener':
      detail='1 кристалл → 18 с подавления · радиус '+DAMPENER_RANGE+' · скорость фауны −42%';
      if(connected)title=p.elapsed>0?'Поле готово / активно':p.crystal>0?'Ожидает угрозу':'Нужен кристалл';
      progress=clamp(p.elapsed/DAMPENER_INTERVAL);progressLabel='Остаток заряда';break;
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
      detail=powerOverride?'Принудительное питание включено':online?'Устройств в сети: '+n+' / '+units.length+(reserveTime(units)>0?' · резерв '+Math.ceil(reserveTime(units)/1000)+' с':''):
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
      if(p.volumeGrid){const stages=volumeProgrammeStages(volumeProgramme,units,{powerOverride}),done=stages.filter(s=>s.done).length;detail='Подтверждённые полевые испытания · '+done+' / '+stages.length;progress=clamp(done/stages.length);progressLabel='Готовность аванпоста';break;}
      detail='Сканер: '+(scanner??0)+' / 3';
      if(Number.isFinite(rocketModules)){
        detail+=' · '+(sampleStage==='open'?'Свободная геологоразведка':sampleStage==='installed'?'Образец установлен':sampleStage==='delivered'?'Образец доставлен · установи анализатор':sampleStage==='carried'?'Образец ещё в экспедиции':'Нужен образец из пещеры');
        progress=clamp(rocketModules/ROCKET_MODULES);progressLabel='Наземная подготовка '+rocketModules+' / '+ROCKET_MODULES;
      }else{progress=clamp((scanner??0)/3);progressLabel='Сканер';}
      break;
    case 'lamp':
      title=connected?'Местность освещена':'Свет отключён';detail='Кристаллический свет · без топлива';
      break;
    default:
      if(cargoCapacity){detail='Буфер: '+cargo+' / '+cargoCapacity;progress=clamp(cargo/cargoCapacity);progressLabel='Заполненность';}
  }
  return {connected,switched,powerText,powerTone,powerState,hp,hpMax,healthFraction:clamp(hp/hpMax),
    title,detail,progress,progressLabel,cargo,cargoCapacity,sharedCargo,resourceList,
    healAmount:Math.max(0,Math.min(40,100-health)),
    canHeal:p.kind==='medbay'&&connected&&health<100&&p.fiber>0&&p.elapsed>=4500,
    canPack:p.kind==='medbay'&&connected&&p.fiber>0&&p.elapsed>=4500};
}

// Only fields visible on the inspection panel invalidate it. Include dynamic
// resources so a future resource or building recipe doesn't require a UI fork.
export function inspectionUIKey(p){
  return p?[p.id,p.kind,p.enabled,p.powered,p.dir,p.portLane,p.hp,p.maxHp,p.filter,p.process,p.routeTo,p.freightLevel,p.freightDepth,p.freightCount,
    ...resourceKeys.map(k=>p[k]??0),Math.floor((p.elapsed??0)/100),p.deposit?.reserve]:[];
}

// The authoritative result uses 'moved' for quantities of several different
// actions, including restored health and assembled modules. Only transfers
// should be presented as moved cargo.
export function baseServiceFeedback(type,result){
  if(result.error==='full')return {heal:'Здоровье полное','medgel-use':'Здоровье полное','rocket-module':'Все ступени наземной подготовки завершены',scanner:'Сканер полностью настроен'}[type]??null;
  if(result.error)return null;
  if(type==='heal')return Number.isFinite(result.moved)?'Медстанция: +'+result.moved+' здоровья':'Здоровье восстановлено';
  if(type==='medgel-pack')return 'Биогель упакован: K — использовать в походе';
  if(type==='medgel-use')return 'Биогель: +'+result.moved+' здоровья';
  if(type==='rocket-module')return 'Технологическая ступень подтверждена';
  return null;
}

// Online progression always comes from the current authoritative snapshot.
// A local cave map cache can outlive the scene after returning to the base.
export function expeditionUIProgress(scene){
  const network=scene.snapshot?.cave,local=scene.expedition;
  return {scanner:network?.scanner??local?.scanner??0,rocketModules:network?.rocketModules??local?.rocketModules,sampleStage:network?.expedition?.stage??local?.sample?.stage};
}
