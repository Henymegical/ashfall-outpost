import {caveCanStand} from './cave-creature-ai.js';
import {isExcavatable,wallMineCandidate} from './cave-excavation.js';
import {caveOreAt,geologicalExcavationReward} from './ore-geology.js';
export const FOLLOW_STAGE=4,FOLLOW_SPEED=34,FOLLOW_RADIUS=7,PROBE_BUFFER=18;
export const FOLLOW_UPGRADE=Object.freeze({mechanism:2,circuit:1,cell:1,wire:2});
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const DIRS=[[1,0],[-1,0],[0,1],[0,-1]];
export const probeCargoCount=p=>Object.values(p.cargo??{}).reduce((n,v)=>n+v,0);
export const canBufferCut=(layout,probe,id)=>probeCargoCount(probe)+Object.values(geologicalExcavationReward(layout,id)).reduce((n,v)=>n+v,0)<=PROBE_BUFFER;
export const rememberProbeCut=(probe,id)=>{
 probe.cuts??=[];if(!probe.cuts.includes(id))probe.cuts.push(id);
 // Recent connected excavation history guides branches. The layout's dug
 // mask, not this small memory, is the permanent no-double-mining authority.
 if(probe.cuts.length>24)probe.cuts.shift();
};
function clearProbePath(layout,veins,probe,to,others){
 const n=Math.max(1,Math.ceil(dist(probe,to)/5));
 for(let i=1;i<=n;i++){const p={x:probe.x+(to.x-probe.x)*i/n,y:probe.y+(to.y-probe.y)*i/n};
  if(!caveCanStand(layout,veins,p.x,p.y,FOLLOW_RADIUS)||others.some(o=>o!==probe&&dist(o,p)<22))return false;
 }
 return true;
}
// Only the same mineral family in a contiguous physical neighbour of a cut
// is considered. A candidate is a real exposed face reached from already
// excavated floor, never a remote mineral lookup, move teleport or reward.
export function planProbeFollow(layout,veins,probe,others,linked){
 const cols=layout.grid[0].length,rows=layout.grid.length,seen=new Set(),candidates=[];
 let hasVein=false,hasAccess=false,hasLink=false,hasSpace=false;
 for(const id of [...(probe.cuts??[]),probe.targetId]){
  if(!layout.dug.has(id))continue;
  const x=id%cols,y=Math.floor(id/cols);
  for(const [dx,dy] of DIRS){
   const nx=x+dx,ny=y+dy,targetId=ny*cols+nx;
   if(nx<1||ny<1||nx>=cols-1||ny>=rows-1||!isExcavatable(layout,targetId)||caveOreAt(layout,targetId)?.key!==probe.followKey)continue;
   hasVein=true;
   // A previous cut can expose the same cell from different sides. Evaluate
   // every distinct face before choosing one by physical travel distance.
   const k=targetId+':'+id;if(seen.has(k))continue;seen.add(k);
   if(others.some(o=>o!==probe&&(!o.completed&&o.targetId===targetId||o.relocation?.targetId===targetId)))continue;
   const faceX=(nx+.5)*64-dx*32,faceY=(ny+.5)*64-dy*32,point={x:faceX-dx*18,y:faceY-dy*18,targetId,faceX,faceY};
   const distance=dist(probe,point);
   if(distance>180||!wallMineCandidate(layout,point,targetId)||!clearProbePath(layout,veins,probe,point,others))continue;
   hasAccess=true;
   if(!linked(point))continue;hasLink=true;
   if(!canBufferCut(layout,probe,targetId))continue;hasSpace=true;
   candidates.push({...point,distance,grade:caveOreAt(layout,targetId).grade});
  }
 }
 candidates.sort((a,b)=>a.distance-b.distance||b.grade-a.grade||a.targetId-b.targetId);
 const selected=candidates[0];
 return selected?{target:{x:selected.x,y:selected.y,targetId:selected.targetId,faceX:selected.faceX,faceY:selected.faceY},status:'relocating'}:
  {target:null,status:!hasVein?'vein-end':!hasAccess?'blocked':!hasLink?'waiting-link':!hasSpace?'waiting-buffer':'blocked'};
}
export function moveProbeFollow(layout,veins,probe,others,linked,dt){
 const goal=probe.relocation;if(!goal)return 'blocked';
 const distance=dist(probe,goal),step=Math.min(distance,FOLLOW_SPEED*Math.max(0,dt)/1000);
 const next=distance<=.001?goal:{x:probe.x+(goal.x-probe.x)*step/distance,y:probe.y+(goal.y-probe.y)*step/distance};
 if(!clearProbePath(layout,veins,probe,next,others))return 'blocked';
 if(!linked(next))return 'waiting-link';
 probe.x=next.x;probe.y=next.y;
 if(distance>step+.001)return 'relocating';
 probe.targetId=goal.targetId;probe.faceX=goal.faceX;probe.faceY=goal.faceY;probe.relocation=null;probe.elapsed=0;probe.completed=layout.dug.has(probe.targetId);
 if(probe.completed)rememberProbeCut(probe,probe.targetId);
 return probe.completed?'done':'working';
}
