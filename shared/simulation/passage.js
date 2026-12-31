import {basis,project as flatProject} from './projection.js';
import {MAX_CAVE_SECTOR,chooseCavePassage,shaftSite} from './cave-sector.js';
import {distanceToProp,RADIUS} from './world.js';
import {mixSeed,randomSource} from './geography.js';

const TILE=64,COLS=9,ROWS=13;
export const PASSAGE_UPPER='upper',PASSAGE_LOWER='lower',PASSAGE_WIDTH=COLS*TILE,PASSAGE_HEIGHT=ROWS*TILE;
export const PASSAGE_TRIGGER=16;
export const PASSAGE_COOLDOWN=1300;
export const validPassageDepth=n=>Number.isInteger(n)&&n>=1&&n<=MAX_CAVE_SECTOR;
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
const cache=new Map();
export function surveyPassage(seed,depth){
 if(!validPassageDepth(depth))throw RangeError('Invalid passage depth');
 const key=(seed??0)+':'+depth;if(cache.has(key))return cache.get(key);
 const rand=randomSource(mixSeed((seed??5409)^Math.imul(depth,0x6213d95a))),grid=Array.from({length:ROWS},()=>Array(COLS).fill('#')),center=4;
 // The shaft mouth is a narrow fractured run, not a second grotto.
 // Every row keeps the physical centre reachable; asymmetric ledges grow
 // progressively inward, with no sudden 5-cell chamber in the middle.
 for(let y=1;y<ROWS-1;y++){
  grid[y][center]='.';
  const margin=Math.min(y-1,ROWS-2-y);
  if(margin>=2){
   const side=rand()<.5?-1:1;
   grid[y][center+side]='.';
   if(margin>=4&&rand()<.35)grid[y][center-side]='.';
  }
 }
 const upper={x:(center+.5)*TILE,y:(ROWS-2+.5)*TILE},lower={x:(center+.5)*TILE,y:1.5*TILE};
 grid[ROWS-2][center]='e';grid[1][center]='e';
 const z=(y)=>clamp((y-PASSAGE_HEIGHT/2)*.16+3*Math.sin((y-PASSAGE_HEIGHT/2)/75),-54,54);
 const height=(x,y)=>z(y);
 const relief=passageRelief(height);

 function open(x,y,r=RADIUS){
  for(let j=Math.floor((y-r)/TILE);j<=Math.floor((y+r)/TILE);j++)for(let i=Math.floor((x-r)/TILE);i<=Math.floor((x+r)/TILE);i++){
   const cell=grid[j]?.[i];if(cell&&cell!=='#')continue;
   const dx=x-clamp(x,i*TILE,(i+1)*TILE),dy=y-clamp(y,j*TILE,(j+1)*TILE);if(dx*dx+dy*dy<r*r)return false;
  }
  return true;
 }
 const result={passage:true,sector:depth,seed,grid,rooms:[{x:center,y:Math.floor(ROWS/2),rx:1,ry:4}],exit:upper,upper,lower,dug:new Set(),pockets:[],digSites:[],nativeOpen:open,open,relief};
 cache.set(key,result);if(cache.size>80)cache.delete(cache.keys().next().value);return result;
}
export function passageArrival(layout,side){
 const p=side===PASSAGE_LOWER?layout.lower:layout.upper;
 return {x:p.x,y:p.y+(side===PASSAGE_LOWER?64:-64)};
}
export function passageExitSide(layout,position){
 if(position.y>=layout.upper.y-12&&Math.abs(position.x-layout.upper.x)<TILE*.8)return PASSAGE_UPPER;
 if(position.y<=layout.lower.y+12&&Math.abs(position.x-layout.lower.x)<TILE*.8)return PASSAGE_LOWER;
 return null;
}
// Automatic entry is restricted to crossing a physical portal threshold.
// The explicit T interaction is retained as a convenient accessibility option.
export function surfaceWalkPassage(position,mouth,worldDirection){
 if(!mouth||!worldDirection||worldDirection.y>-.15)return null;
 if(position.y<mouth.y+mouth.h-4||position.x<mouth.x-4||position.x>mouth.x+mouth.w+4)return null;
 return distanceToProp(position,mouth)<=RADIUS+3?{depth:1,side:PASSAGE_UPPER}:null;
}
export function caveWalkPassage(layout,position,state,moving){
 if(!moving||layout?.passage)return null;
 const passage=chooseCavePassage(layout,position,state);
 if(passage==='descend'){
  const shaft=shaftSite(layout);if(shaft&&Math.hypot(position.x-shaft.x,position.y-shaft.y)<=PASSAGE_TRIGGER)return {depth:layout.sector+1,side:PASSAGE_UPPER};
 }
 if((passage==='ascend'||passage==='surface')&&Math.hypot(position.x-layout.exit.x,position.y-layout.exit.y)<=PASSAGE_TRIGGER)return {depth:layout.sector,side:PASSAGE_LOWER};
 return null;
}

export function passageRelief(height){
 const project=(x,y,above=0)=>{const p=flatProject(x,y);p.y-=height(x,y)+above;return p;};
 const unproject=(x,y)=>{
  const {c,s,tilt}=basis();let lo=-96,hi=96;
  for(let n=0;n<27;n++){const q=(lo+hi)/2,d=(y+q)/tilt;if(height(x*c+d*s,d*c-x*s)>q)lo=q;else hi=q;}
  const d=(y+(lo+hi)/2)/tilt;return {x:x*c+d*s,y:d*c-x*s};
 };
 return {width:PASSAGE_WIDTH,heightUnits:PASSAGE_HEIGHT,height,project,unproject};
}
