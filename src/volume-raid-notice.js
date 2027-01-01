import {repairStationSupply,REPAIR_RANGE} from '../shared/simulation/base-services.js';
import {volumeUnitCenter,volumeGridToRadial} from '../shared/simulation/volume-grid.js';
import {planetDistance} from '../shared/simulation/planet-sphere.js';
import {vlength,vsub,vscale,vnorm,vadd,VOLUME_RADIUS} from '../shared/simulation/planet-volume.js';
// A warning derived from actual network/structure state, not an estimate of
// combat outcome. Global counts are supplemented with the actual threatened
// site proximity. Terrain and the spread of a raid can still change coverage.
export function volumeRaidDefenseStatus(units=[],coreHealth=150,focus=null,world=null){
 const turrets=units.filter(u=>u.kind==='turret'&&u.hp>0),ready=turrets.filter(u=>u.enabled!==false&&u.powered).length;
 const core=Math.max(0,Math.min(150,Math.round(Number(coreHealth)||0))),defence=turrets.length?`Турели в сети ${ready}/${turrets.length}`:'Турелей нет';
 const repairs=units.filter(u=>u.kind==='repairbay'&&u.hp>0),supplied=repairs.filter(u=>u.enabled!==false&&u.powered&&repairStationSupply(u)).length;
 const patches=repairs.filter(u=>u.enabled!==false&&u.powered).reduce((n,u)=>n+Math.floor(u.ore??0)+(u.volumeGrid?Math.floor((u.stone??0)/3):0),0);
 let severity=core<=50||ready===0?'critical':core<100||ready<turrets.length||repairs.length&&supplied<repairs.length?'warning':'ready';
 const maintenance=repairs.length?`\nРемонт в сети ${supplied}/${repairs.length} · зарядов ${patches}`:core<100?'\nНет ремонтного узла':'';
 let local=null,localText='',exposed=null;
 if(world){
  const online=turrets.filter(u=>u.enabled!==false&&u.powered).map(u=>volumeUnitCenter(world,u)).filter(Boolean).map(p=>vadd(p,vscale(vnorm(p),22)));
  const maintenance=repairs.filter(u=>u.enabled!==false&&u.powered&&repairStationSupply(u)).map(u=>volumeGridToRadial(u.x+u.w/2,u.y+u.h/2)).filter(Boolean);
  const production=units.filter(u=>u.hp>0&&u.volumeGrid&&['drill','furnace','assembler','freight','cooler'].includes(u.kind)).map(u=>volumeUnitCenter(world,u)).filter(Boolean);
  const counts=production.map(p=>online.reduce((n,q)=>n+(vlength(vsub(q,p))<300?1:0),0)),unguarded=counts.filter(n=>!n).length,unserviced=production.filter(p=>!maintenance.some(q=>planetDistance(q,p,VOLUME_RADIUS)<=REPAIR_RANGE)).length;
  exposed={total:production.length,unguarded,unserviced};
  if(production.length){if((unguarded||unserviced)&&severity==='ready')severity='warning';localText='\nПромоборудование: вне радиуса турелей '+unguarded+'/'+production.length+' · без ремонта '+unserviced+'/'+production.length;
   localText+='\nМинимум турелей рядом: '+Math.min(...counts);}
 }
 const damaged=units.filter(u=>u.hp>0&&u.hp<u.maxHp&&['drill','furnace','assembler','freight','cooler','crate','belt','feeder','machine'].includes(u.kind));
 if(damaged.length){const worst=Math.min(...damaged.map(u=>Math.round(100*u.hp/u.maxHp)));if(severity==='ready')severity='warning';if(worst<=35)severity='critical';localText+='\nПовреждено установок: '+damaged.length+' · минимум '+worst+'%';}
 if(world&&focus?.remote&&Array.isArray(focus.position)&&focus.position.length===3&&focus.position.every(Number.isFinite)){
  const nearbyTurrets=turrets.filter(u=>{const p=volumeUnitCenter(world,u);return p&&vlength(vsub(vadd(p,vscale(vnorm(p),22)),focus.position))<300;});
  const nearbyRepairs=repairs.filter(u=>{const p=volumeGridToRadial(u.x+u.w/2,u.y+u.h/2);return p&&planetDistance(p,focus.position,VOLUME_RADIUS)<=REPAIR_RANGE;});
  local={ready:nearbyTurrets.filter(u=>u.enabled!==false&&u.powered).length,total:nearbyTurrets.length,supplied:nearbyRepairs.filter(u=>u.enabled!==false&&u.powered&&repairStationSupply(u)).length,repairTotal:nearbyRepairs.length};
  localText+='\nПромзона: рядом турели '+local.ready+'/'+local.total+' · ремонт '+local.supplied+'/'+local.repairTotal;
  if(!local.ready){severity='critical';localText+='\nНет местной защиты';}
  else if(!local.supplied){if(severity==='ready')severity='warning';localText+='\nНет снабжённого ремонта рядом';}
 }
 return {ready,total:turrets.length,core,severity,supplied,repairTotal:repairs.length,patches,local,exposed,text:`${defence} · ядро ${core}/150`+maintenance+localText};
}
