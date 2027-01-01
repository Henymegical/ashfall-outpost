export function volumeEcologyReadout(eco){
 if(!eco||eco.state==='raid')return null;
 const value=Math.max(0,Math.min(100,Math.round(Number(eco.exposure)||0))),name=eco.state==='rising'?'растёт':eco.state==='falling'?'спадает':'тихо';
 return {value,state:eco.state,text:'Эконагрузка '+value+'% · '+name,warning:eco.state==='rising'&&value>=75};
}
