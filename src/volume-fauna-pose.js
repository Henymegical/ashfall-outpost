import {PIXEL_SIZE} from './pixel-brush.js';
// One live, tiny raster per visible creature. This is not a rotation
// atlas: the existing procedural PixelBrush authoring still computes every
// pose, but its overlapping colored scanlines are composited exactly once
// before fog/alpha/depth in WebGL. It avoids partial batches of a moving body.
export function volumeFaunaPoseSize(kind){if(kind==='human')return {w:96,h:96,ox:48,oy:60};return ['mimic','roottrap','warden','prism','crusher'].includes(kind)?{w:160,h:144,ox:80,oy:88}:{w:64,h:64,ox:32,oy:40};}
export function createFaunaPosePainter(ctx,size){const {w,h,ox,oy}=size;let bounds=null,count=0,dirty=false;
 return {get bounds(){return bounds;},get count(){return count;},get dirty(){return dirty;},markUploaded(){dirty=false;},
  clear(){ctx.globalAlpha=1;ctx.clearRect(0,0,w,h);bounds=null;count=0;dirty=true;return this;},
  fillStyle(color=0xffffff,alpha=1){ctx.fillStyle='#'+(color>>>0).toString(16).padStart(6,'0').slice(-6);ctx.globalAlpha=alpha;return this;},
  fillRect(x,y,width,height){const ix=ox+Math.round(x/PIXEL_SIZE),iy=oy+Math.round(y/PIXEL_SIZE),iw=Math.round(width/PIXEL_SIZE),ih=Math.round(height/PIXEL_SIZE);if(iw<1||ih<1)return this;
   const x0=Math.max(0,ix),y0=Math.max(0,iy),x1=Math.min(w,ix+iw),y1=Math.min(h,iy+ih);if(x1<=x0||y1<=y0)return this;ctx.fillRect(x0,y0,x1-x0,y1-y0);count++;bounds=bounds?{x0:Math.min(bounds.x0,x0),y0:Math.min(bounds.y0,y0),x1:Math.max(bounds.x1,x1),y1:Math.max(bounds.y1,y1)}:{x0,y0,x1,y1};return this;}
 };
}
let serial=0;
export function createVolumeFaunaPoseView(scene,kind){
 // The fallback is reserved for a missing CanvasTexture implementation;
 // normal WebGL and Canvas clients both use coherent composited art.
 const size=volumeFaunaPoseSize(kind),key='volume-live-fauna-'+(++serial),texture=scene.textures.createCanvas?.(key,size.w,size.h);if(!texture)return scene.add.graphics();
 texture.setFilter(1);const painter=createFaunaPosePainter(texture.context,size),view=scene.add.image(0,0,key).setOrigin(size.ox/size.w,size.oy/size.h);
 view.volumeFaunaPixelStep=PIXEL_SIZE;view.volumeFaunaPaints=0;view.volumeFaunaDrawCount=0;view.volumeFaunaPaintBounds=null;
 view.clear=function(){painter.clear();return this;};view.fillStyle=function(color,alpha){painter.fillStyle(color,alpha);return this;};view.fillRect=function(x,y,w,h){painter.fillRect(x,y,w,h);return this;};
 view.uploadFaunaPose=()=>{if(!painter.dirty)return false;const begin=performance.now();texture.refresh();texture.setFilter(1);view.volumeFaunaUploadMs=performance.now()-begin;view.volumeFaunaUploadBytes=size.w*size.h*4;painter.markUploaded();view.volumeFaunaPaintBounds=painter.bounds;view.volumeFaunaDrawCount=painter.count;view.volumeFaunaPaints++;return true;};
 view.once('destroy',()=>{if(scene.textures.exists(key))scene.textures.remove(key);});return view;
}
