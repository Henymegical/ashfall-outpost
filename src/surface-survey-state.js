const CELL=64;
export const surveyGrid=(width,height)=>{const cell=Math.max(CELL,Math.ceil(Math.max(width,height)/256/CELL)*CELL);return {cols:Math.ceil(width/cell),rows:Math.ceil(height/cell),cell};};
export function fullSurfaceSurvey(cols,rows){return new Set(Array.from({length:cols*rows},(_,i)=>i));}
export function surfaceSurveyRange(scanner=0,sampleStage){
 return 3.3+Math.max(0,Math.min(3,Number(scanner)||0))*.35+(sampleStage==='installed'?1.4:0);
}
export function revealSurvey(visited,position,cols,rows,range=3.3,cell=CELL){
 const col=Math.floor(position.x/cell),row=Math.floor(position.y/cell),r=Math.max(0,Math.min(10,Math.ceil(range)));let added=0;
 for(let j=Math.max(0,row-r);j<Math.min(rows,row+r+1);j++)for(let i=Math.max(0,col-r);i<Math.min(cols,col+r+1);i++){
  if(Math.hypot(i-col,j-row)>range)continue;
  const id=j*cols+i;if(!visited.has(id)){visited.add(id);added++;}
 }
 return added;
}

export function revealBeaconCoverage(visited,units,cols,rows,cell=CELL){
 let added=0;for(const p of units??[])if(p.kind==='beacon'&&p.powered&&p.hp>0)added+=revealSurvey(visited,{x:p.x+p.w/2,y:p.y+p.h/2},cols,rows,9,cell);return added;
}
