import {moveActor,MOVE_SPEED} from './world.js';
import {shaftSite,shaftDiscovered,MAX_CAVE_SECTOR} from './cave-sector.js';
import {caveCanStand} from './cave-creature-ai.js';
import {technologyOpen} from './expedition.js';
import {undergroundFrame,undergroundSeams,surfaceMouthAnchor,caveUpperAnchor} from './underground-topology.js';

// A sheet disambiguates overlapping XY footprints in the same XYZ world.
// Only storage, interaction IDs and legacy snapshots use chart-local XY.
export const sheetDepth=p=>p.zone==='surface'?0:p.zone==='passage'?p.passageDepth:p.caveSector;
export const throatHalfWidth=21;
export const passageHalfWidth=distance=>throatHalfWidth+Math.max(0,distance)*.22+Math.max(0,distance-96)*.35;
export function worldFrame(terrain,p){
  return undergroundFrame(terrain,p.zone,sheetDepth(p));
}
export function localPoint(frame,p){
  return {x:p.x-frame.offset.x,y:p.y-frame.offset.y};
}
export function physicalPoint(frame,p){
  return {x:p.x+frame.offset.x,y:p.y+frame.offset.y,z:frame.height(p.x,p.y)+frame.offset.z};
}

// Test a directed segment, never a proximity radius. Crossing from the
// side or walking beneath a shaft elsewhere on the same sheet is impossible.
function crossing(terrain,frame,start,end,access){
  if(frame.zone==='passage'){
    const {upper,lower}=undergroundSeams(terrain,frame.depth);
    if(end.y>upper.pointB.y)return upper.a;
    if(end.y<lower.pointA.y)return lower.b;
    return frame;
  }
  if(start.y===end.y||access.locked)return frame;
  if(frame.zone==='surface'){
    const a=surfaceMouthAnchor(terrain);
    if(start.y<a.y||end.y>=a.y)return frame;
  }else{
    const layout=access.cave(frame.depth).layout;
    if(end.y>start.y){
      const exit=caveUpperAnchor(layout);
      if(start.y>exit.y||end.y<=exit.y||Math.abs(end.x-exit.x)>throatHalfWidth)return frame;
      return undergroundFrame(terrain,'passage',frame.depth);
    }
    const shaft=shaftSite(layout);
    if(!shaft||start.y<shaft.y||end.y>=shaft.y||Math.abs(end.x-shaft.x)>throatHalfWidth)return frame;
    return shaftDiscovered(layout,shaft)&&technologyOpen(access.expedition)
      ?undergroundFrame(terrain,'passage',frame.depth+1):frame;
  }
  return Math.abs(end.x-surfaceMouthAnchor(terrain).x)<=throatHalfWidth?undergroundFrame(terrain,'passage',1):frame;
}

export function sheetOpen(terrain,frame,p,access){
  if(frame.zone==='surface')return access.surface(p.x,p.y);
  if(frame.zone==='cave'){
    const cave=access.cave(frame.depth);
    return caveCanStand(cave.layout,cave.veins,p.x,p.y);
  }
  const {upper,lower}=undergroundSeams(terrain,frame.depth);
  const d=Math.min(upper.pointB.y-p.y,p.y-lower.pointA.y);
  return Math.abs(p.x-upper.pointB.x)<=passageHalfWidth(d)&&frame.layout.open(p.x,p.y);
}

export function walkWorld(terrain,actor,direction,ms,access){
  let frame=worldFrame(terrain,actor);
  if(frame.zone==='surface'){
    const a=surfaceMouthAnchor(terrain);
    if(Math.hypot(actor.x-a.x,actor.y-a.y)>64+Math.hypot(direction.x,direction.y)*ms*MOVE_SPEED/1000){
      moveActor(actor,direction,ms,access.surface);
      actor.world=physicalPoint(frame,actor);
      return false;
    }
  }
  const world=physicalPoint(frame,actor);
  const steps=Math.max(1,Math.ceil(Math.hypot(direction.x,direction.y)*ms*MOVE_SPEED/5000));
  let changed=false;
  for(let i=0;i<steps;i++){
    const start=localPoint(frame,world);
    const resolve=(x,y)=>crossing(terrain,frame,start,{x:x-frame.offset.x,y:y-frame.offset.y},access);
    moveActor(world,direction,ms/steps,(x,y)=>{
      const next=resolve(x,y);
      if(next!==frame&&frame.zone==='passage'&&Math.abs(x-frame.offset.x-frame.layout.upper.x)>throatHalfWidth)return false;
      return sheetOpen(terrain,next,localPoint(next,{x,y}),access);
    });
    const next=resolve(world.x,world.y);
    if(next!==frame){
      changed=true;
      actor.passageSide=next.zone==='passage'?(frame.depth===next.depth?'lower':'upper'):'';
      actor.zone=next.zone;
      actor.caveSector=next.depth||1;
      actor.passageDepth=next.zone==='passage'?next.depth:0;
      frame=next;
    }
  }
  const p=localPoint(frame,world);
  actor.x=p.x;actor.y=p.y;
  world.z=frame.offset.z+frame.height(p.x,p.y);
  actor.world=world;
  return changed;
}

export function restoreJourney(terrain,data,access){
  if(!data||!Number.isInteger(data.depth)||data.depth<1||data.depth>MAX_CAVE_SECTOR||
    !['passage','cave'].includes(data.zone)||!data.world||
    ![data.world.x,data.world.y,data.world.z].every(Number.isFinite))return;
  const actor={zone:data.zone,caveSector:data.depth,passageDepth:data.zone==='passage'?data.depth:0,passageSide:data.side};
  const frame=worldFrame(terrain,actor),p=localPoint(frame,data.world);
  if(!sheetOpen(terrain,frame,p,access)||Math.abs(physicalPoint(frame,p).z-data.world.z)>.01)return;
  if(actor.zone==='passage'){
    const {upper,lower}=undergroundSeams(terrain,data.depth);
    if(p.y<lower.pointA.y||p.y>upper.pointB.y)return;
  }
  return {...actor,...p};
}
