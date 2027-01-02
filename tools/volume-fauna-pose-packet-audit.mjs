
import {createDeferredFaunaPosePainter,createFaunaPosePainter,volumeFaunaPoseSize} from '../src/volume-fauna-pose.js';
import {placeActor} from '../src/primitives.js';
import {renderSurfaceCreature} from '../src/surface-ecology-visual.js';
const specs=[
 ...['grazer','shellback','runner','bloom','glider','mimic','roottrap'].map(kind=>({kind,surface:true})),
 ...['lamellid','spitter','skitter','bell','spindle','warden','crusher','burrower','prism'].map(kind=>({kind})),{kind:'human',human:true}
];
const p={x:100,y:100};
function make(spec,deferred,verify=false){
 const size=volumeFaunaPoseSize(spec.kind),pixels=new Uint32Array(verify?size.w*size.h:0);
 const real={globalAlpha:1,fillStyle:'#000000',fillRect(x,y,w,h){
  if(!verify)return;
  const c=parseInt(this.fillStyle.slice(1),16),r=c>>>16,g=(c>>>8)&255,b=c&255,a=this.globalAlpha;
  for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++){
   const k=j*size.w+i,d=pixels[k],da=(d&255)/255,oa=a+da*(1-a);
   if(!oa)continue;
   const mix=(src,dest)=>Math.round((src*a+dest*da*(1-a))/oa);
   pixels[k]=((mix(r,d>>>24)<<24)|(mix(g,(d>>>16)&255)<<16)|(mix(b,(d>>>8)&255)<<8)|Math.round(oa*255))>>>0;
  }
 },clearRect(){if(verify)pixels.fill(0);},getImageData(){return {data:pixels};}};
 const calls=[];let fillN=0,clearN=0;
 const ctx=verify?{
  get globalAlpha(){return real.globalAlpha;},set globalAlpha(x){real.globalAlpha=x;},get fillStyle(){return real.fillStyle;},set fillStyle(x){real.fillStyle=x;},
  fillRect(...v){calls.push([v,real.fillStyle,real.globalAlpha]);real.fillRect(...v);},clearRect(...v){calls.push(['clear',v]);real.clearRect(...v);}
 }:real;
 const owned=deferred?createDeferredFaunaPosePainter(ctx,size):createFaunaPosePainter(ctx,size);
 const view={scene:{volumeMode:true},setPosition(){return this;},setDepth(){return this;},setVisible(){return this;},clear(){owned.clear();return this;},fillStyle(c,a){owned.fillStyle(c,a);return this;},fillRect(...v){owned.fillRect(...v);return this;}};
 return {owned,view,real,size,calls,spec,upload(){if(deferred)return owned.commit();if(!owned.dirty)return false;owned.markUploaded();return true;}};
}
function draw(o,frame,mixed,repeat=false){
 const {spec,view}=o,time=1000+(repeat?0:frame)*33,angle=mixed?frame*.182+.1:.1,moving=mixed&&frame%5!==0,direction={x:Math.cos(angle),y:Math.sin(angle)},phase=mixed?frame*.22:0;
 if(spec.surface)renderSurfaceCreature(view,p,{kind:spec.kind,moving,dx:direction.x,dy:direction.y,screenHeading:direction,aimX:direction.x,aimY:direction.y,walkPhase:phase,windupUntil:0,flashUntil:0,lastAttackAt:0,phase:undefined},time,time);
 else if(spec.human)placeActor(view,p,direction,false,{time,moving,walkPhase:phase,gait:moving?1:0});
 else placeActor(view,p,null,false,{species:spec.kind,time,direction,moving,gait:moving?1:0,walkPhase:phase,attack:0,brace:0,dash:0,exposed:0});
}
const eq=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
function verify(mixed,repeated){
 let count=0,skips=0,spans=0,frames=0,oldFill=0,newFill=0,oldClear=0,newClear=0;const peaks={};
 for(const spec of specs){
  const a=make(spec,false,true),b=make(spec,true,true);
  for(let f=0;f<45;f++){
   a.calls.length=b.calls.length=0;draw(a,f,mixed,repeated);draw(b,f,mixed,repeated);
   const upA=a.upload(),upB=b.upload();
   if(upA){count++;spans=Math.max(spans,a.owned.count);peaks[spec.kind]=Math.max(peaks[spec.kind]??0,a.owned.count);if(!upB)skips++;}oldFill+=a.calls.filter(c=>c[0]!=='clear').length;newFill+=b.calls.filter(c=>c[0]!=='clear').length;oldClear+=a.calls.filter(c=>c[0]==='clear').length;newClear+=b.calls.filter(c=>c[0]==='clear').length;
   if(upB&&JSON.stringify(a.calls)!==JSON.stringify(b.calls))throw Error('command mismatch '+spec.kind+' '+f);
   if(!upB&&b.calls.length)throw Error('skip touched canvas');
   const aa=a.real.getImageData(0,0,a.size.w,a.size.h).data,bb=b.real.getImageData(0,0,b.size.w,b.size.h).data;
   if(!eq(aa,bb))throw Error('px mismatch '+spec.kind+' '+f);
   frames++;
  }
 }
 return {frames,count,skips,maxSpans:spans,oldFill,newFill,oldClear,newClear,peaks};
}
function timed(mixed,repeated,deferred){
 const samples=specs.map(s=>make(s,deferred)),n=180;let uploads=0,bytes=0;const start=performance.now();
 for(let f=0;f<n;f++)for(const o of samples){draw(o,f,mixed,repeated);if(o.upload()){uploads++;bytes+=o.size.w*o.size.h*4;}}
 // Zero-cost mock paint. The timing measures JS overhead only, not GPU/Canvas.
 for(const o of samples)o.real.getImageData(0,0,o.size.w,o.size.h);
 return {ms:performance.now()-start,uploads,bytes};
}
try{
 const result={species:specs.map(s=>s.kind),verification:{static:verify(false,false),mixed:verify(true,false),repeated:verify(false,true)}};
 for(const [name,mixed,repeated] of [['static',false,false],['mixed',true,false],['repeated',false,true]]){
  timed(mixed,repeated,false);timed(mixed,repeated,true);const pairs=[];
  for(let r=0;r<3;r++){const d=r%2?timed(mixed,repeated,true):null,a=timed(mixed,repeated,false),b=d??timed(mixed,repeated,true);pairs.push({old:a,new:b});}
  result[name]=pairs;
 }
 console.log(JSON.stringify(result));
}catch(e){console.error(e);process.exitCode=1;}
