import {prepareOcclusionMask,cacheOcclusionMask,coverageNeedsReadback} from './occlusion-mask.js';
// Integer scanlines keep projected edges sharp at any camera zoom.
// The same painter targets cached scenery and live Phaser graphics.
export const PIXEL_SIZE = 1.6;
export class PixelBrush {
  constructor(target, step = PIXEL_SIZE, geometryScale = 1) {
    this.target = target;
    this.step = step;
    this.geometryScale = geometryScale;
  }
  fillStyle(color, alpha = 1) {
    this.alpha=alpha;
    this.target.fillStyle(color, alpha);
    return this;
  }
  lineStyle(width, color, alpha = 1) {
    this.pen = Math.max(1, Math.round(width * this.geometryScale / this.step));
    return this.fillStyle(color, alpha);
  }
  span(x, y, w, h = 1) {
    const s = this.step;
    if (w > 0) {
      this.target.fillRect(x*s, y*s, w*s, h*s);
      if(this.opaqueRows&&this.alpha>=.8)for(let row=y;row<y+h;row++){
        const spans=this.opaqueRows.get(row)??[];spans.push([x,x+w]);this.opaqueRows.set(row,spans);
      }
    }
  }
  actorSilhouette(){
    const out=[],s=this.step;
    for(const [row,spans] of this.opaqueRows??[]){
      spans.sort((a,b)=>a[0]-b[0]);let run=null;
      for(const span of spans){
        if(!run)run=span.slice();
        else if(span[0]<=run[1])run[1]=Math.max(run[1],span[1]);
        else{out.push([run[0]*s,row*s,run[1]*s,(row+1)*s]);run=span.slice();}
      }
      if(run)out.push([run[0]*s,row*s,run[1]*s,(row+1)*s]);
    }
    return out;
  }
  fillRect(x,y,w,h) {
    const k=this.geometryScale;
    x*=k;y*=k;w*=k;h*=k;
    const s = this.step;
    const left=Math.round(x/s),top=Math.round(y/s);
    this.span(left,top,Math.max(1,Math.round((x+w)/s)-left),Math.max(1,Math.round((y+h)/s)-top));
    return this;
  }
  lineBetween(x,y,u,v) {
    const k=this.geometryScale;
    x*=k;y*=k;u*=k;v*=k;
    const s = this.step, size = this.pen, inset = Math.floor(size/2);
    const a = Math.round(x/s), b = Math.round(y/s);
    const dx = Math.round(u/s)-a, dy = Math.round(v/s)-b;
    const steps = Math.max(1,Math.abs(dx),Math.abs(dy));
    for (let i=0;i<=steps;i++) {
      this.span(a+Math.round(i*dx/steps)-inset,b+Math.round(i*dy/steps)-inset,size,size);
    }
    return this;
  }
  strokePoints(points,closed) {
    for(let i=closed?0:1;i<points.length;i++){
      const a=points[(i+points.length-1)%points.length], b=points[i];
      this.lineBetween(a.x,a.y,b.x,b.y);
    }
    return this;
  }
  fillPoints(points) {
    if(this.geometryScale!==1)points=points.map(p=>({x:p.x*this.geometryScale,y:p.y*this.geometryScale}));
    const s=this.step;
    const ys=points.map(p=>p.y/s);
    const bottom=Math.ceil(Math.max(...ys));
    for(let y=Math.floor(Math.min(...ys));y<bottom;y++){
      const cuts=[];
      for(let i=0,j=points.length-1;i<points.length;j=i++){
        if((ys[i]>y+.5)===(ys[j]>y+.5)) continue;
        const t=(y+.5-ys[i])/(ys[j]-ys[i]);
        cuts.push(Math.round((points[i].x+t*(points[j].x-points[i].x))/s));
      }
      cuts.sort((a,b)=>a-b);
      for(let i=1;i<cuts.length;i+=2) this.span(cuts[i-1],y,cuts[i]-cuts[i-1]);
    }
    return this;
  }
  fillEllipse(x,y,w,h) {
    const k=this.geometryScale;
    x*=k;y*=k;w*=k;h*=k;
    const s=this.step, rows=Math.max(1,Math.round(h/s));
    for(let i=0;i<rows;i++){
      const half=w/(2*s)*Math.sqrt(1-((2*i+1)/rows-1)**2);
      this.span(Math.round(x/s-half),Math.round(y/s-rows/2)+i,Math.max(1,Math.round(2*half)));
    }
    return this;
  }
  strokeEllipse(x,y,w,h) {
    const count=Math.max(8,Math.ceil(Math.PI*Math.max(w,h)*this.geometryScale/this.step));
    return this.strokePoints(Array.from({length:count},(_,i)=>{
      const a=2*Math.PI*i/count;
      return {x:x+w*.5*Math.cos(a),y:y+h*.5*Math.sin(a)};
    }),true);
  }
}

// Reuse a CPU-backed alpha scratch canvas. The actual texture retains its
// original painter, canvas and GPU upload path. Its integer fill rectangles
// are mirrored only to derive coverage; no GPU texture readback is needed.
let coverageCanvas;
function alphaScratch(width,height){
  if(typeof document==='undefined')return null;
  coverageCanvas??=document.createElement('canvas');
  coverageCanvas.width=width;coverageCanvas.height=height;
  return coverageCanvas.getContext('2d',{willReadFrequently:true});
}
// Bounds are in projected world coordinates. The texture origin stays at the
// ground contact point, including for asymmetric buildings and tall antennas.
export function pixelImage(scene,key,x,y,left,top,right,bottom,paint,reuse=null,captureOcclusion=false,textureOnly=false,prepaintCanvas=false) {
  const step=PIXEL_SIZE, ox=Math.ceil(-left/step), oy=Math.ceil(-top/step);
  if(!scene.textures.exists(key)){
    const width=ox+Math.ceil(right/step),height=oy+Math.ceil(bottom/step);
    let tex,source,ctx;
    if(prepaintCanvas&&typeof document!=='undefined'){
      source=document.createElement('canvas');source.width=width;source.height=height;
      ctx=source.getContext('2d',{willReadFrequently:true});ctx.imageSmoothingEnabled=false;
    }else{tex=scene.textures.createCanvas(key,width,height);source=tex.getSourceImage();ctx=tex.context;}
    ctx.translate(ox,oy);
    const coverage=captureOcclusion&&tex?alphaScratch(source.width,source.height):null;
    if(coverage){coverage.translate(ox,oy);coverage.fillStyle='#fff';}
    paint(new PixelBrush({
      fillStyle(color,alpha) {
        ctx.fillStyle='#'+color.toString(16).padStart(6,'0');
        ctx.globalAlpha=alpha;
        if(coverage)coverage.globalAlpha=alpha;
      },
      fillRect(a,b,w,h) {
        const x=Math.round(a/step),y=Math.round(b/step),width=Math.round(w/step),height=Math.round(h/step);
        ctx.fillRect(x,y,width,height);if(coverage)coverage.fillRect(x,y,width,height);
      },
    },step));
    if(coverage){
      const rgba=coverage.getImageData(0,0,source.width,source.height).data;
      if(coverageNeedsReadback(rgba))prepareOcclusionMask(source);
      else cacheOcclusionMask(source,rgba);
    }else if(captureOcclusion)prepareOcclusionMask(source);
    // Immutable world art is painted before registering it: upload completed pixels
    // once instead of uploading an empty canvas and immediately refreshing it.
    if(!tex)tex=scene.textures.addCanvas(key,source);else tex.refresh();
    tex.setFilter(1);
  }
  if(captureOcclusion)prepareOcclusionMask(scene.textures.get(key).getSourceImage());
  if(textureOnly)return scene.textures.get(key);
  const image=reuse?reuse.setTexture(key).setPosition(x,y).setScale(step):scene.add.image(x,y,key).setScale(step);
  return image.setOrigin(ox/image.width,oy/image.height);
}
