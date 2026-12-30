import {RAID_NAMES} from '../shared/simulation/surface-ecology.js';
export function raidCountdown(ms){
 if(!Number.isFinite(ms)||ms<0)return '';
 const seconds=Math.ceil(ms/1000);return `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;
}
export function defenseTelemetry(units){
 const list=Array.isArray(units)?units:Object.values(units??{});let total=0,active=0,critical=0;
 for(const unit of list)if(unit.kind==='turret'){total++;if(unit.powered)active++;if((unit.hp??100)/(unit.maxHp??100)<=.35)critical++;}
 return {total,active,critical};
}
export function baseRadio({phase,coreHealth=150,nextWaveIn=Infinity,hasCore=true,defenses,raidSignal}){
 if(!hasCore)return ' · ⚠ Ядро не установлено';
 if(coreHealth<=0)return ' · ⚠ Ядро разрушено';
 if(phase==='wave')return ` · ⚠ База под атакой · Ядро ${coreHealth}/150${defenses&&defenses.active===0?' · Нет активных турелей':''}`;
 if(nextWaveIn<=30000)return ` · ⚠ ${RAID_NAMES[raidSignal]??'Сигнал роя'} ${raidCountdown(nextWaveIn)} · Ядро ${coreHealth}/150`;
 if(coreHealth<120)return ` · ⚠ Ядро повреждено ${coreHealth}/150`;
 if(defenses?.total>0&&defenses.active===0)return ' · ⚠ Оборона без питания';
 if(defenses?.critical>0)return ' · ⚠ Турели требуют ремонта';
 return '';
}
export function preparationHint(units){
 const generator=units.some(u=>u.kind==='machine'&&u.enabled),turrets=units.filter(u=>u.kind==='turret'&&u.powered).length;
 if(!generator)return 'Перед вылазкой: 5 — генератор, 6 — турель';
 if(!turrets)return 'Подключи турель (6), чтобы база защищалась сама';
 if(!units.some(u=>u.kind==='drill'&&u.powered))return `Защита: ${turrets} активн. · Бур (1) на руду`;
 if(!units.some(u=>u.kind==='furnace'&&u.powered))return 'Соедини бур и плавильню (3) конвейером (2)';
 if(!units.some(u=>u.kind==='belt'))return 'Конвейер (2) переносит материал между машинами';
 return `Защита: ${turrets} активн. · Проверь выход слитков на склад (T)`;
}
