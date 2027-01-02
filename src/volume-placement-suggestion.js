import {gridFaceAt,validVolumeFootprint,VOLUME_GRID_CELL} from '../shared/simulation/volume-grid.js';
export const UNEVEN_VOLUME_SITE='Нужна ровная площадка';
// Ordered nearby chart cells, never an atlas gap or invalid footprint. The
// real game's placement validator still decides whether any is buildable.
export function volumeBuildSuggestionCells(cell,kind,w,h,radius=3){
 const face=gridFaceAt(cell.x,cell.y)?.face;if(!face)return [];const out=[];
 for(let dy=-radius;dy<=radius;dy++)for(let dx=-radius;dx<=radius;dx++){if(!dx&&!dy)continue;const x=cell.x+dx*VOLUME_GRID_CELL,y=cell.y+dy*VOLUME_GRID_CELL;if(gridFaceAt(x,y)?.face!==face||!validVolumeFootprint({kind,x,y,w,h}))continue;out.push({x,y,face,distance:dx*dx+dy*dy});}
 return out.sort((a,b)=>a.distance-b.distance||a.y-b.y||a.x-b.x).map(({distance,...cell})=>cell);
}
// Do not run dozens of accurate ground rays on the render thread just
// because the cursor grazed bad terrain. Search small, timed slices. The
// suggestion is advisory only, never moves the ghost or places the object.
export function createVolumePlacementSuggestion({clock=()=>performance.now(),maxChecks=2,maxMs=1.5,interval=75}={}){
 let key=null,queue=[],cursor=0,candidate=null,next=-Infinity,checks=0;
 function reset(){if(key===null)return;key=null;queue=[];cursor=0;candidate=null;next=-Infinity;checks=0;}
 return {reset,update(request,validate){if(!request){reset();return null;}if(request.key!==key){key=request.key;queue=volumeBuildSuggestionCells(request.cell,request.kind,request.w,request.h);cursor=0;candidate=null;next=-Infinity;checks=0;}
  const now=clock();if(now<next)return candidate;next=now+interval;const start=clock();let slice=0;if(candidate){slice++;if(!validate(candidate))return candidate;candidate=null;}
  for(;cursor<queue.length&&slice<maxChecks;slice++){if(slice&&clock()-start>=maxMs)break;const c=queue[cursor++];checks++;if(!validate(c)){candidate=c;break;}}
  return candidate;
 },get metrics(){return {checks,pending:!candidate&&cursor<queue.length,exhausted:!candidate&&cursor>=queue.length};}};
}
