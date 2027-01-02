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
// The texture dimensions are <=160, so all clipped rectangle coordinates
// fit in one Uint32. Two reusable packets retain only the last exact pose.
// On an unusually large pose we paint immediately rather than grow without
// bound. No angle, motion, color or alpha quantization is introduced.
export function createDeferredFaunaPosePainter(ctx,size,{maxSpans=8192}={}){
 const {w,h,ox,oy}=size;
 const limit=Math.max(1,Math.min(8192,Math.floor(maxSpans)||8192));
 const buffer=n=>({rect:new Uint32Array(n),color:new Uint32Array(n),alpha:new Float64Array(n)});
 let pending=buffer(Math.min(128,limit)),previous=buffer(Math.min(128,limit)),previousCount=-1;
 let count=0,xMin=w,yMin=h,xMax=0,yMax=0,dirty=false,overflow=false,same=false;
 let color=0,alpha=1,lastColor=-1,lastAlpha=1;
 const hex=c=>'#'+c.toString(16).padStart(6,'0');
 function resetCanvas(){ctx.globalAlpha=1;ctx.clearRect(0,0,w,h);lastColor=-1;lastAlpha=1;}
 function paint(rect,c,a){
  if(c!==lastColor){ctx.fillStyle=hex(c);lastColor=c;}
  if(a!==lastAlpha){ctx.globalAlpha=a;lastAlpha=a;}
  ctx.fillRect(rect>>>24,(rect>>>16)&255,(rect>>>8)&255,rect&255);
 }
 function replay(n){for(let i=0;i<n;i++)paint(pending.rect[i],pending.color[i],pending.alpha[i]);}
 function grow(){
  const next=buffer(Math.min(limit,pending.rect.length*2));
  next.rect.set(pending.rect);next.color.set(pending.color);next.alpha.set(pending.alpha);pending=next;
 }
 return {
  get bounds(){return count?{x0:xMin,y0:yMin,x1:xMax,y1:yMax}:null;},get count(){return count;},get dirty(){return dirty;},
  clear(){count=0;xMin=w;yMin=h;xMax=yMax=0;dirty=true;overflow=false;same=previousCount>=0;alpha=1;return this;},
  fillStyle(c=0xffffff,a=1){color=(c>>>0)&0xffffff;if(a>=0&&a<=1&&Number.isFinite(Number(a)))alpha=Number(a);return this;},
  fillRect(x,y,width,height){
   const ix=ox+Math.round(x/PIXEL_SIZE),iy=oy+Math.round(y/PIXEL_SIZE),iw=Math.round(width/PIXEL_SIZE),ih=Math.round(height/PIXEL_SIZE);if(iw<1||ih<1)return this;
   const x0=Math.max(0,ix),y0=Math.max(0,iy),x1=Math.min(w,ix+iw),y1=Math.min(h,iy+ih);if(x1<=x0||y1<=y0)return this;
   if(!Number.isFinite(x0+y0+x1+y1))return this;
   const rect=((x0<<24)|(y0<<16)|((x1-x0)<<8)|(y1-y0))>>>0;
   if(count===limit&&!overflow){
    overflow=true;previousCount=-1;same=false;resetCanvas();replay(count);
   }
   if(overflow)paint(rect,color,alpha);
   else{
    if(count===pending.rect.length)grow();
    pending.rect[count]=rect;pending.color[count]=color;pending.alpha[count]=alpha;
    if(same&&(count>=previousCount||rect!==previous.rect[count]||color!==previous.color[count]||alpha!==previous.alpha[count]))same=false;
   }
   count++;if(x0<xMin)xMin=x0;if(y0<yMin)yMin=y0;if(x1>xMax)xMax=x1;if(y1>yMax)yMax=y1;return this;
  },
  commit(){
   if(!dirty)return false;dirty=false;
   if(overflow)return true;
   if(same&&count===previousCount)return false;
   resetCanvas();replay(count);
   const swap=previous;previous=pending;pending=swap;previousCount=count;
   return true;
  }
 };
}

let serial=0;
export function createVolumeFaunaPoseView(scene,kind){
 // The fallback is reserved for a missing CanvasTexture implementation;
 // normal WebGL and Canvas clients both use coherent composited art.
 const size=volumeFaunaPoseSize(kind),key='volume-live-fauna-'+(++serial),texture=scene.textures.createCanvas?.(key,size.w,size.h);if(!texture)return scene.add.graphics();
 texture.setFilter(1);const painter=createDeferredFaunaPosePainter(texture.context,size),view=scene.add.image(0,0,key).setOrigin(size.ox/size.w,size.oy/size.h);
 view.volumeFaunaPixelStep=PIXEL_SIZE;view.volumeFaunaPaints=0;view.volumeFaunaDrawCount=0;view.volumeFaunaPaintBounds=null;
 view.clear=function(){painter.clear();return this;};view.fillStyle=function(color,alpha){painter.fillStyle(color,alpha);return this;};view.fillRect=function(x,y,w,h){painter.fillRect(x,y,w,h);return this;};
 view.uploadFaunaPose=()=>{if(!painter.commit())return false;const begin=performance.now();texture.refresh();texture.setFilter(1);view.volumeFaunaUploadMs=performance.now()-begin;view.volumeFaunaUploadBytes=size.w*size.h*4;view.volumeFaunaPaintBounds=painter.bounds;view.volumeFaunaDrawCount=painter.count;view.volumeFaunaPaints++;return true;};
 view.once('destroy',()=>{if(scene.textures.exists(key))scene.textures.remove(key);});return view;
}
