import {annexDiscovered} from '../shared/simulation/cave-annexes.js';
// The visible geometry and material use precisely the same mined-cell mask.
// A native enclosed annex is solid-looking until the player cuts a real
// opening, whether through its visible fracture or a self-dug route.
export function caveExcavationMap(layout){
 const hidden=new Set((layout.annexes??[]).filter(a=>!annexDiscovered(layout,a)).flatMap(a=>a.cells));
 return layout.grid.map((row,y)=>row.map((c,x)=>{
  const id=y*row.length+x;if(hidden.has(id))return '#';
  return ['#','d'].includes(c)?layout.dug.has(id)?'.':'#':c;
 }));
}
