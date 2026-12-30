export function raidCountdown(ms){
 if(!Number.isFinite(ms)||ms<0)return '';
 const seconds=Math.ceil(ms/1000);return `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;
}
export function baseRadio({phase,coreHealth=150,nextWaveIn=Infinity,hasCore=true}){
 if(!hasCore)return ' · ⚠ Ядро не установлено';
 if(coreHealth<=0)return ' · ⚠ Ядро разрушено';
 if(phase==='wave')return ` · ⚠ База под атакой · Ядро ${coreHealth}/150`;
 if(nextWaveIn<=30000)return ` · ⚠ Сигнал роя ${raidCountdown(nextWaveIn)} · Ядро ${coreHealth}/150`;
 if(coreHealth<120)return ` · ⚠ Ядро повреждено ${coreHealth}/150`;
 return '';
}
export function preparationHint(units){
 const generator=units.some(u=>u.kind==='machine'&&u.enabled),turrets=units.filter(u=>u.kind==='turret'&&u.powered).length;
 if(!generator)return 'Перед вылазкой: 5 — генератор, 6 — турель';
 if(!turrets)return 'Подключи турель (6), чтобы база защищалась сама';
 return `Защита: ${turrets} активн. · F — добыча, T — взаимодействие`;
}
