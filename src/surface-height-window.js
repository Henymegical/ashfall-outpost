import {groundViewRadius} from './surface-chunks.js';
const align=(v,step)=>Math.ceil(v/step)*step;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
// Keep a world-anchored local height raster. Its entire visible lens ray and
// blur kernel remain inside the region. Movement between adjacent windows
// changes neither the underlying terrain triangles nor their projected sample
// alignment; a 512-unit guard band prevents rebuilds every movement frame.
export function surfaceHeightWindow(position,worldWidth,worldHeight,screenWidth,screenHeight,zoom,previous=null){
 const radius=groundViewRadius(screenWidth,screenHeight,zoom)+160;
 const span=align(Math.max(3072,(radius+640)*2),512);
 const width=Math.min(worldWidth,span),height=Math.min(worldHeight,span);
 if(previous&&previous.width===width&&previous.height===height&&
  (previous.x===0||position.x-radius>=previous.x)&&(previous.x+width===worldWidth||position.x+radius<=previous.x+width)&&
  (previous.y===0||position.y-radius>=previous.y)&&(previous.y+height===worldHeight||position.y+radius<=previous.y+height))return previous;
 const x=clamp(Math.round((position.x-width/2)/512)*512,0,worldWidth-width),y=clamp(Math.round((position.y-height/2)/512)*512,0,worldHeight-height);
 return {x,y,width,height};
}
