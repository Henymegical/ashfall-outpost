import {PixelBrush,PIXEL_SIZE} from './pixel-brush.js';
import {footprint,withYaw,BASE_YAW} from './projection.js';
import {paintSurfaceRelief} from './terrain-visual.js';
export const SURFACE_MATERIAL_REVISION=3;
export function surfaceMaterialPlan(seed,width,height,chunk){
 const {x,y,w,h,i,j}=chunk,margin=32;
 const corners=withYaw(BASE_YAW,()=>footprint(Math.max(0,x-margin),Math.max(0,y-margin),Math.min(width,x+w+margin)-Math.max(0,x-margin),Math.min(height,y+h+margin)-Math.max(0,y-margin)));
 const left=Math.min(...corners.map(p=>p.x))-4,right=Math.max(...corners.map(p=>p.x))+4,top=Math.min(...corners.map(p=>p.y))-4,bottom=Math.max(...corners.map(p=>p.y))+4;
 const ox=Math.ceil(-left/PIXEL_SIZE),oy=Math.ceil(-top/PIXEL_SIZE);
 return {key:`terrain-frontier-v${SURFACE_MATERIAL_REVISION}-${seed}-${i}-${j}`,x,y,w,h,margin,ox,oy,width:ox+Math.ceil(right/PIXEL_SIZE),height:oy+Math.ceil(bottom/PIXEL_SIZE)};
}
// Exactly the same world material and integer scanline rendering on the
// main HTML canvas and the worker's OffscreenCanvas. The worker transfers
// raw RGBA, avoiding ImageBitmap colour/alpha conversion.
export function paintSurfaceCanvas(ctx,plan){
 ctx.save();ctx.translate(plan.ox,plan.oy);
 const g=new PixelBrush({
  fillStyle(color,alpha){ctx.fillStyle='#'+color.toString(16).padStart(6,'0');ctx.globalAlpha=alpha;},
  fillRect(a,b,w,h){ctx.fillRect(Math.round(a/PIXEL_SIZE),Math.round(b/PIXEL_SIZE),Math.round(w/PIXEL_SIZE),Math.round(h/PIXEL_SIZE));},
 },PIXEL_SIZE);
 withYaw(BASE_YAW,()=>paintSurfaceRelief(g,plan.w,plan.h,plan.x,plan.y,plan.margin));
 ctx.restore();
}
export const surfaceMaterialBytes=p=>p.width*p.height*4;
export function compareSurfacePixels(a,b){
 if(a.length!==b.length)return {equal:false,different:Math.max(a.length,b.length),maxDelta:255};
 let different=0,maxDelta=0;for(let i=0;i<a.length;i++){const d=Math.abs(a[i]-b[i]);if(d){different++;maxDelta=Math.max(maxDelta,d);}}
 return {equal:different===0,different,maxDelta};
}
