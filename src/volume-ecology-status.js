export function volumeEcologyReadout(eco){
 if(!eco||eco.state==='raid')return null;
 const value=Math.max(0,Math.min(100,Math.round(Number(eco.exposure)||0))),name=eco.state==='rising'?'растёт':eco.state==='falling'?'спадает':'тихо';
 return {value,state:eco.state,text:'Эконагрузка '+value+'% · '+name,warning:eco.state==='rising'&&value>=75};
}

export function volumeEcologyDetails(eco){
 if(!eco||eco.state==='raid')return '';
 if(eco.state==='falling'&&Number.isFinite(eco.calmSeconds)&&eco.calmSeconds>0){const t=Math.ceil(eco.calmSeconds),minutes=Math.floor(t/60),seconds=t%60;return 'При тишине до 25% ≈ '+minutes+':'+String(seconds).padStart(2,'0');}
 if(eco.state==='rising'){const causes=[];if(eco.haulActive)causes.push('работает шахтная линия');if((eco.industryActivity??eco.activity)>0)causes.push('работают станки');if(eco.noise>=8)causes.push('громкая добыча или бой');return causes.length?'Эконагрузка: '+causes.join(' · '):'';}
 return eco.state==='quiet'?'Промышленная тревога затихла. Местная фауна всё ещё живёт рядом.':'';
}
