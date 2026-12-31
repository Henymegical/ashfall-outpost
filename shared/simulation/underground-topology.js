import {surveyCave} from './cave-layout.js';
import {shaftSite,MAX_CAVE_SECTOR} from './cave-sector.js';
import {passageRelief,surveyPassage,PASSAGE_UPPER,PASSAGE_LOWER} from './passage.js';
import {withTerrain,terrainHeight} from './terrain.js';
import {RADIUS} from './world.js';
import {project as flatProject} from './projection.js';

// Region-local simulation keeps its compact stable tile IDs. This continuous
// three-dimensional address space assembles every real terrain region and
// sloping connector at shared physical seam anchors. It is not a teleport
// graph or an artificial world-depth counter.
const cache=new WeakMap();
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const surfaceMouthAnchor=terrain=>({x:terrain.mouth.x+terrain.mouth.w/2,y:terrain.mouth.y+terrain.mouth.h+RADIUS});
export const caveUpperAnchor=layout=>({x:layout.exit.x,y:layout.exit.y-12});
export const passageAnchor=(layout,side)=>({x:side===PASSAGE_UPPER?layout.upper.x:layout.lower.x,y:side===PASSAGE_UPPER?layout.upper.y-12:layout.lower.y+12});
const make=(zone,depth,layout,offset,height)=>({zone,depth,layout,offset,height});
function toWorld(frame,p,above=0){return {x:frame.offset.x+p.x,y:frame.offset.y+p.y,z:frame.offset.z+frame.height(p.x,p.y)+above};}
function align(frame,source,target,localHeight){const global=toWorld(frame,source);return {x:global.x-target.x,y:global.y-target.y,z:global.z-localHeight(target.x,target.y)};}
function topology(terrain){
 let t=cache.get(terrain);if(t)return t;
 const height=(x,y)=>withTerrain(terrain,()=>terrainHeight(x,y));
 t={terrain,surface:make('surface',0,null,{x:0,y:0,z:0},height),caves:new Map(),passages:new Map(),seams:new Map(),built:0};cache.set(terrain,t);return t;
}
function ensure(t,depth){
 for(let n=t.built+1;n<=depth;n++){
  const upper=n===1?t.surface:t.caves.get(n-1);
  const surfacePoint=n===1?surfaceMouthAnchor(t.terrain):shaftSite(upper.layout);
  if(!surfacePoint)throw Error('Missing upward world portal at depth '+n);
  const ramp=surveyPassage(t.terrain.seed,n),up=passageAnchor(ramp,PASSAGE_UPPER),down=passageAnchor(ramp,PASSAGE_LOWER);
  const previous=make('passage',n,ramp,align(upper,surfacePoint,up,ramp.relief.height),ramp.relief.height);
  // Optional sealed annexes only add native geology outside the original
  // bounds; portal IDs and relief are verified invariant. A topology query
  // therefore needs no duplicated annex or visible material generation.
  const layout=surveyCave(n,t.terrain.seed,{annexes:false}),caveAnchor=caveUpperAnchor(layout);
  const next=make('cave',n,layout,align(previous,down,caveAnchor,layout.relief.height),layout.relief.height);
  // Match the entire transverse profile of both lips, including grade.
  // Never mutate surveyPassage's seed cache shared by other rooms.
  const blend=d=>{const t=clamp((d-6)/104,0,1);return 1-t*t*(3-2*t);};
  function height(x,y){
    const high=y>(up.y+down.y)/2,end=high?up:down;
    const dy=y-end.y,weight=blend(Math.abs(dy)),z=ramp.relief.height(x,y);
    if(!weight)return z;
    const frame=high?upper:next,anchor=high?surfacePoint:caveAnchor;
    const dx=clamp(x-end.x,-32,32),s=clamp(dy,-14,14);
    const lip=frame.height(anchor.x+dx,anchor.y+s)+frame.offset.z-previous.offset.z;
    // Keep the longitudinal ramp gradient outside the immediate join.
    const delta=lip-ramp.relief.height(x,end.y+s);
    return z+weight*delta;
  }
  previous.height=height;
  previous.layout={...ramp,relief:passageRelief(height),surfaceBlend:n===1?{terrain:t.terrain,offset:previous.offset}:null};
  t.passages.set(n,previous);t.caves.set(n,next);
  t.seams.set(n,{depth:n,upper:{a:upper,b:previous,pointA:surfacePoint,pointB:up},lower:{a:previous,b:next,pointA:down,pointB:caveAnchor}});
  t.built=n;
 }
}
export function undergroundFrame(terrain,zone,depth=1){
 const t=topology(terrain);if(zone==='surface')return t.surface;
 if(!Number.isInteger(depth)||depth<1||depth>MAX_CAVE_SECTOR||!['cave','passage'].includes(zone))return null;
 ensure(t,depth);return zone==='cave'?t.caves.get(depth):t.passages.get(depth);
}
export function undergroundSeams(terrain,depth){
 const t=topology(terrain);ensure(t,depth);return t.seams.get(depth);
}
export const worldAddress=(terrain,zone,depth,position,above=0)=>{const frame=undergroundFrame(terrain,zone,depth);return frame?toWorld(frame,position,above):null;};
export function regionScreenPoint(from,to,position,above=0){
 const global=toWorld(to,position,above),p=flatProject(global.x-from.offset.x,global.y-from.offset.y);
 return {x:p.x,y:p.y-(global.z-from.offset.z)};
}
// Convert actual portal-relative lateral displacement and overshoot to the
// adjoining piece; only the 2-unit handoff margin ensures the target begins
// inside its physical seam instead of immediately reopening the same portal.
export function portalTransfer(terrain,depth,side,fromZone,position){
 const seams=undergroundSeams(terrain,depth),link=side===PASSAGE_UPPER?seams.upper:seams.lower;
 const source=link.a.zone===fromZone?link.a:link.b.zone===fromZone?link.b:null;if(!source)return null;
 const forward=source===link.a,target=forward?link.b:link.a,from=forward?link.pointA:link.pointB,to=forward?link.pointB:link.pointA;
 const sameDirection=forward?-1:1,deltaX=position.x-from.x,deltaY=position.y-from.y;
 const lateral=Math.abs(deltaX)<=96?clamp(deltaX,-25,25):0,overshoot=Math.abs(deltaY)<=96?clamp(sameDirection*deltaY,2,20):2;
 return {zone:target.zone,depth:target.depth,position:{x:to.x+lateral,y:to.y+sameDirection*overshoot},anchor:{...to},sourceAnchor:{...from}};
}
