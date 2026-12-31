import {surveyCave} from '../shared/simulation/cave-layout.js';
import {withTerrain} from '../shared/simulation/terrain.js';
import {createMatch} from '../shared/simulation/match.js';
import {SPAWN,canStand} from '../shared/simulation/world.js';
import {caveCanStand} from '../shared/simulation/cave.js';
import {shaftSite} from '../shared/simulation/cave-sector.js';
export function path(a,b,can,step=24){
 const todo=[{p:a,via:[]}],seen=new Set();
 for(const {p,via} of todo){
  if(via.length>200)break;
  if(Math.hypot(p.x-b.x,p.y-b.y)<step*.85)return [...via,b];
  for(const [x,y] of [[p.x+step,p.y],[p.x-step,p.y],[p.x,p.y-step],[p.x,p.y+step]]){
   const key=x+':'+y;
   if(seen.has(key)||!can(x,y)||!can((x+p.x)/2,(y+p.y)/2))continue;
   seen.add(key);todo.push({p:{x,y},via:[...via,{x,y}]});
  }
 }
}
export function route(seed){
 const m=createMatch(0,seed),{mouth}=m.terrain,c=m.cave,{layout:l}=c,shaft=shaftSite(l);
 const a={x:mouth.x+mouth.w/2,y:mouth.y+mouth.h+46};
 const surface=withTerrain(m.terrain,()=>path(SPAWN,a,(x,y)=>canStand(x,y,m.props,19),16));
 const start={x:l.exit.x,y:l.exit.y-64},end={x:shaft.x,y:shaft.y+30};
 const cave=path(start,end,(x,y)=>caveCanStand(l,c.veins,x,y,18),32)
 return {surface,cave,shaft,exit:l.exit,second:surveyCave(2,seed).exit,a,seed};
}
