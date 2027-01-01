// A warning derived from actual network/structure state, not an estimate of
// combat outcome. The counts are global; a remote district can still lack
// local cover even when the network has powered turrets elsewhere.
export function volumeRaidDefenseStatus(units=[],coreHealth=150){
 const turrets=units.filter(u=>u.kind==='turret'&&u.hp>0),ready=turrets.filter(u=>u.enabled!==false&&u.powered).length;
 const core=Math.max(0,Math.min(150,Math.round(Number(coreHealth)||0))),defence=turrets.length?`Турели в сети ${ready}/${turrets.length}`:'Турелей нет';
 const severity=core<=50||ready===0?'critical':core<100||ready<turrets.length?'warning':'ready';
 return {ready,total:turrets.length,core,severity,text:`${defence} · ядро ${core}/150`};
}
