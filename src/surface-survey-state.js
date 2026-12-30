const CELL=64;
export const surveyGrid=(width,height)=>({cols:Math.ceil(width/CELL),rows:Math.ceil(height/CELL)});
export function revealSurvey(visited,position,cols,rows,range=3.3){
 const col=Math.floor(position.x/CELL),row=Math.floor(position.y/CELL);let added=0;
 for(let j=Math.max(0,row-4);j<Math.min(rows,row+5);j++)for(let i=Math.max(0,col-4);i<Math.min(cols,col+5);i++){
  if(Math.hypot(i-col,j-row)>range)continue;
  const id=j*cols+i;if(!visited.has(id)){visited.add(id);added++;}
 }
 return added;
}
