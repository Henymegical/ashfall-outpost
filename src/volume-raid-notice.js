import {repairStationSupply} from '../shared/simulation/base-services.js';
// A warning derived from actual network/structure state, not an estimate of
// combat outcome. The counts are global; a remote district can still lack
// local cover even when the network has powered turrets elsewhere.
export function volumeRaidDefenseStatus(units=[],coreHealth=150){
 const turrets=units.filter(u=>u.kind==='turret'&&u.hp>0),ready=turrets.filter(u=>u.enabled!==false&&u.powered).length;
 const core=Math.max(0,Math.min(150,Math.round(Number(coreHealth)||0))),defence=turrets.length?`Турели в сети ${ready}/${turrets.length}`:'Турелей нет';
 const repairs=units.filter(u=>u.kind==='repairbay'&&u.hp>0),supplied=repairs.filter(u=>u.enabled!==false&&u.powered&&repairStationSupply(u)).length;
 const patches=repairs.filter(u=>u.enabled!==false&&u.powered).reduce((n,u)=>n+Math.floor(u.ore??0)+(u.volumeGrid?Math.floor((u.stone??0)/3):0),0);
 const severity=core<=50||ready===0?'critical':core<100||ready<turrets.length||repairs.length&&supplied<repairs.length?'warning':'ready';
 const maintenance=repairs.length?`\nРемонт в сети ${supplied}/${repairs.length} · зарядов ${patches}`:core<100?'\nНет ремонтного узла':'';
 return {ready,total:turrets.length,core,severity,supplied,repairTotal:repairs.length,patches,text:`${defence} · ядро ${core}/150`+maintenance};
}
