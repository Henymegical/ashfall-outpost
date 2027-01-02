// UI guidance follows actual line state; it never grants progression or cargo.
export function volumeHaulGuidance(h,programme,{cargo=0,headCount=0,atLower=false,canRetarget=false,stationPresent=true}={}){
 if(!h||h.mode==='trace'||!programme)return '';
 const head=h.head;
 const hematite=programme.autoHematiteDelivered??0,graphite=programme.autoGraphiteDelivered??0,iron=programme.autoIronDelivered??0;
 const target=hematite<60?'гематит':graphite<30?'графит':null;
 const progress=hematite<60||graphite<30||iron<30?`Автоматическая цепочка: гематит ${Math.min(hematite,60)}/60 · графит ${Math.min(graphite,30)}/30 · железо ${Math.min(iron,30)}/30.`:'';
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
 }else if(atLower){
  if(canRetarget&&target)hint=`Следующая цель: ${target}. Перенеси нижнюю площадку к подходящей жиле или установи головку здесь, если жила рядом.`;
  else if(target)hint=`Ищи ${target} рядом с нижней площадкой и установи головку на стену.`;
 }
 if(!hint&&iron<30&&hematite>=60&&graphite>=30)hint='Направь оба вида сырья через дозатор в плавильню, а готовое железо — на склад.';
 return [progress,hint].filter(Boolean).join(' ');
}
