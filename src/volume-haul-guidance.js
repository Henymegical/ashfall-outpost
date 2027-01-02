import {VOLUME_HAUL_RAW,VOLUME_HAUL_CAPACITY} from '../shared/simulation/volume-haul-line.js';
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
