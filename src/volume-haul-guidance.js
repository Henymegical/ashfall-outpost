import {VOLUME_HAUL_RAW,VOLUME_HAUL_CAPACITY} from '../shared/simulation/volume-haul-line.js';
import {displayedVolumeWitness} from '../shared/simulation/volume-auto-witness.js';
import {volumeFurnaceMode} from '../shared/simulation/materials.js';
import {volumeRepairCoverage} from '../shared/simulation/base-services.js';
import {volumeFeederUnlocked} from '../shared/simulation/volume-programme.js';
import {feederConnection,volumeCargoRouteTerminal,volumeOutputRouteDetails} from '../shared/simulation/factory.js';
const amount=n=>Number.isSafeInteger(n)&&n>0?n:0;
export function volumeHaulCargoOffer(bag,cargo,resource,requested=VOLUME_HAUL_CAPACITY){
 const count=VOLUME_HAUL_RAW.reduce((n,k)=>n+amount(cargo?.[k]),0),free=Math.max(0,VOLUME_HAUL_CAPACITY-count),available=VOLUME_HAUL_RAW.includes(resource)?amount(bag?.[resource]):0,loaded=VOLUME_HAUL_RAW.includes(resource)?amount(cargo?.[resource]):0;
 const quantity=Number.isSafeInteger(requested)&&requested>=1&&requested<=VOLUME_HAUL_CAPACITY?requested:0;
 return {count,free,available,loaded,load:Math.min(free,available,quantity),unload:Math.min(loaded,quantity)};
}
// UI guidance follows actual line state; it never grants progression or cargo.
export function volumeHaulGuidance(h,programme,{cargo=0,headCount=0,atLower=false,canRetarget=false,stationPresent=true}={}){
 if(!h||h.mode==='trace'||!programme)return '';
 const head=h.head;
 const hematite=programme.autoHematiteDelivered??0,graphite=programme.autoGraphiteDelivered??0,iron=programme.autoIronDelivered??0;
 const target=hematite<60?'гематит':graphite<30?'графит':null;
 const delivered=programme.haulMaterialDelivered??(head||hematite>0||graphite>0||iron>0?8:0),first=delivered<8&&!head&&!programme.testAccess;
 const progress=first?`Первая доставка: ${Math.max(0,delivered)}/8.`:hematite<60||graphite<30||iron<30?`Автоматическая цепочка: гематит ${Math.min(hematite,60)}/60 · графит ${Math.min(graphite,30)}/30 · железо ${Math.min(iron,30)}/30.`:'';
 let hint='';
 if(!stationPresent)hint='Лебёдка разрушена. Восстанови её на прежней площадке, чтобы вернуть кабель и капсулу в работу.';
 else if(!h.powered)hint='Подай питание на лебёдку.';
 else if(h.reason==='rock-in-cable-path'||head?.reason==='cable-blocked')hint='Освободи кабель от породы.';
 else if(h.mode==='upper'&&cargo>0)hint='Освободи верхнюю выгрузку: проверь направление лент и место в приёмнике.';
 else if(head){
  const exhausted=['vein-exhausted-or-out-of-reach','foundation-protected','foundation-lost','head-outside-lower-landing'].includes(head.reason);
  if(exhausted&&head.enabled)hint='Останови резак. Дождись автоматического вывоза остатка.';
  else if(!head.enabled&&(headCount>0||cargo>0||h.mode!=='upper'))hint='Дождись пустого буфера головки и возвращения пустой капсулы наверх.';
  else if(!head.enabled)hint='Сними головку, если меняешь забой, или запусти её снова для продолжения добычи.';
  else if(head.reason==='buffer-full')hint='Капсула забирает сырьё автоматически. Не забирай его в рюкзак для зачёта автоматической доставки.';
 }else if(first){
  const remaining=Math.max(0,8-delivered);
  if(h.mode==='lower'&&atLower)hint=cargo>=remaining?'Отправь груз наверх. Головка откроется после фактической выгрузки.':`Загрузи ещё ${remaining-cargo} ед. сырья${cargo>0?' или отправь часть сейчас':''}. Можно смешивать руду и камень, несколько рейсов засчитываются.`;
  else if(h.mode==='upper')hint='Вызови пустую капсулу и загрузи любое добытое сырьё у нижней площадки.';
  else if(h.mode==='up')hint='Дождись фактической выгрузки на поверхности.';
  else if(h.mode==='down')hint='Капсула спускается к нижней площадке.';
 }else if(atLower){
  if(canRetarget&&target)hint=`Следующая цель: ${target}. Перенеси нижнюю площадку к подходящей жиле или установи головку здесь, если жила рядом.`;
  else if(target)hint=`Ищи ${target} рядом с нижней площадкой и установи головку на стену.`;
 }
 if(!hint&&iron<30&&hematite>=60&&graphite>=30)hint='Направь оба вида сырья через дозатор в плавильню, а готовое железо — на склад.';
 return [progress,hint].filter(Boolean).join(' ');
}

// A far factory can lose its warehouse while the player is underground even
// with a healthy core. Show repair coverage for the actual chain, not the core.
export function volumeFactoryMaintenanceWarning(chain,units){
 const targets=chain.filter(({unit})=>unit&&unit.hp>0).map(({unit,name})=>({unit,name,pct:Math.round(unit.hp/Math.max(1,unit.maxHp??100)*100),coverage:volumeRepairCoverage(unit,units)}));
 const damaged=targets.filter(t=>t.pct<75).sort((a,b)=>a.pct-b.pct)[0];
 const uncovered=targets.find(t=>t.coverage.cycles===0);const warning=damaged??uncovered;if(!warning)return '';
 const {coverage,name,pct}=warning,damage=pct<75?` ${pct}% прочности.`:'.';
 const service=coverage.cycles>0?` Ремонт: ${coverage.cycles} оплаченных циклов.`:coverage.powered>0?' Ремонтный узел без реголита/камня.':coverage.nearby>0?' Ближний ремонтный узел обесточен.':' Нет ремонтного узла в 224 м.';
 return 'Перед спуском проверь: '+name+damage+service;
}

// The freight line and the manufacturing chain are different: delivery to
// the raw warehouse qualifies extraction, and a real belt from the furnace
// to the final warehouse qualifies processed iron. Inspect the actual local
// connections instead of assuming a fixed build site or waiting for both ores.
export function volumeHaulFactoryGuidance(station,units,p){
 if(!station||!volumeFeederUnlocked(p))return '';const completed=(p.autoIronDelivered??0)>=30;
 const source=volumeCargoRouteTerminal(station,units);
 if(source?.kind!=='crate')return completed?'':'Для цепочки железа сначала подключи верхнюю выгрузку к складу сырья.';
 const feeders=units.filter(u=>u.kind==='feeder'&&u.hp>0).map(u=>({u,...feederConnection(u,units)})).filter(a=>a.source===source);
 if(!feeders.length)return completed?'':'Поставь дозатор прямо у склада сырья, входом к складу и выходом к плавильне.';
 const direct=feeders.filter(a=>a.destination?.kind==='furnace');
 if(!direct.length)return completed?'':'Подключи соседнюю плавильню прямо к выходу дозатора (без ленты между ними для режима «Авто»).';
 const ready=direct.filter(a=>a.u.filter==='auto'||(['hematite','resonite'].includes(a.u.filter)&&direct.some(b=>b.destination===a.destination&&b.u.filter===(a.u.filter==='hematite'?'resonite':'hematite'))));
 if(!ready.length)return completed?'':'T на дозаторе → «Авто»: он запросит и гематит, и графит из этого склада.';
 for(const a of ready){if(!a.u.powered||!a.destination.powered)continue;const route=volumeOutputRouteDetails(a.destination,units);if(route?.receiver!=='crate'||route.belts<1||!['connected','empty','partial','full'].includes(route.status))continue;
  const maintenance=volumeFactoryMaintenanceWarning([{unit:volumeCargoRouteTerminal(a.destination,units),name:'склад железа'},{unit:a.destination,name:'плавильня'},{unit:a.u,name:'дозатор'},{unit:source,name:'склад сырья'},{unit:station,name:'лебёдка'}],units);
  if(completed)return maintenance;
  const mode=volumeFurnaceMode(a.destination);if(mode!=='auto'&&mode!=='iron')return 'Цепочка подключена, но плавильня сейчас выпускает другой материал. T → «Железо».';
  if(route.status==='full'||route.rows.some(row=>row.key==='iron'&&row.status==='full'))return 'Цепочка подключена, но выход железа заполнен. Освободи готовый склад.';
  const chain=[...new Set([source,a.destination,...direct.filter(b=>b.destination===a.destination).map(b=>b.u)])],total=k=>chain.reduce((n,u)=>n+amount(u[k]),0),h=total('hematite'),g=total('resonite'),need=[];
  if(h<2)need.push((2-h)+' гематита');if(g<1)need.push('1 графита');
  const tags=k=>{const values=chain.map(u=>displayedVolumeWitness(u,k));return values.some(v=>v===null)?null:values.reduce((n,v)=>n+v,0);},ah=tags('hematite'),ag=tags('resonite'),known=ah!==null&&ag!==null,autoNeed=[];if(known){if(ah<2)autoNeed.push((2-ah)+' автоматического гематита');if(ag<1)autoNeed.push('1 автоматического графита');}
  const actual=known?`Из них авто: ${ah}/${ag}. `:'';const shortage=need.length?'Следующая порция: не хватает '+need.join(' и ')+'. ':known&&autoNeed.length?'Для зачётной партии не хватает '+autoNeed.join(' и ')+'. ':'Сырьё для следующей порции есть. ';
  return 'Цепочка подключена: склад сырья → дозатор → плавильня → лента → склад железа. '+(mode==='auto'?'T на печи → «Железо», чтобы графит не расходовался на другие операции. ':'')+`В цепочке всего: гематит ${h}, графит ${g}. `+actual+shortage+'Автоматическое сырьё не перекладывай через рюкзак.'+(maintenance?' '+maintenance:'');
 }
 if(completed)return '';
 if(ready.every(a=>!a.u.powered||!a.destination.powered))return 'Подай питание на дозатор и плавильню.';
 return 'Проведи выход плавильни через хотя бы одну ленту в отдельный склад: прямой склад принимает железо, но не закрывает испытание.';
}
