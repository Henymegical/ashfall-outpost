import {uploadCaveMaterialRows} from './cave-material-upload.js';
import {caveRenderCache} from './cave-render-cache.js';
import {terrainMaterialColor} from './terrain-visual.js';
import {withTerrain} from '../shared/simulation/terrain.js';
import {takePreparedCaveRegion,caveRegionKey} from './cave-region-cache.js';
import {refreshAnnexArt} from './cave-annex-visual.js';
import {annexProfile} from '../shared/simulation/cave-annexes.js';
import {caveStratum,shaftSite} from '../shared/simulation/cave-sector.js';
import {caveOreAt} from '../shared/simulation/ore-geology.js';
import {materialRegion,uploadOpaqueRegion} from './texture-region.js';
import {caveExcavationMap} from './cave-excavation-visual.js';
import {caveRoomPalette} from './cave-room-palette.js';
import {packWallFrames,wallAngleKey} from './cave-wall-atlas.js';
import {applyCaveStoneMaterial,bakeCaveStoneChips,bakeCaveVentFissures,sampleCaveRough} from './cave-floor-material.js';
import {groundMesh} from './ground-mesh.js';
import {basis,cameraSettings,footprint,project} from './projection.js';
import {PixelBrush,PIXEL_SIZE} from './pixel-brush.js';

function wallGeology(layout,id){
 if(layout.passage)return null;
 const shaft=shaftSite(layout);
 const annex=layout.annexes?.find(a=>a.gateId===id);
 return shaft?.gateId===id?{key:'shaft-fissure',color:0x79c6be,grade:3,name:'Трещина в породе'}:annex?{key:'annex-fissure',color:0xd9a970,grade:3,name:annexProfile(annex.kind).name}:caveOreAt(layout,id);
}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
function hash(x,y){
  let n=Math.imul(x+12345,0x1f123bb5)^Math.imul(y+67890,0x5f356495);
  n=Math.imul(n^(n>>>16),0x45d9f3b);n=Math.imul(n^(n>>>16),0x45d9f3b);
  return ((n^(n>>>16))>>>0)/4294967295;
}
function noise(x,y){
  const i=Math.floor(x),j=Math.floor(y),u=smooth(x-i),v=smooth(y-j);
  return lerp(lerp(hash(i,j),hash(i+1,j),u),lerp(hash(i,j+1),hash(i+1,j+1),u),v)-.5;
}
const rgb=(r,g,b)=>(clamp(Math.round(r),0,255)<<16)|(clamp(Math.round(g),0,255)<<8)|clamp(Math.round(b),0,255);
export const caveFloor=(map,x,y,tile=64)=>!!map[Math.floor(y/tile)]?.[Math.floor(x/tile)]&&map[Math.floor(y/tile)][Math.floor(x/tile)]!=='#';
const distToRect=(x,y,i,j,tile)=>Math.hypot(x-clamp(x,i*tile,(i+1)*tile),y-clamp(y,j*tile,(j+1)*tile));

// Sample an exact signed tile-boundary distance on a small subgrid, then interpolate
// it as material shading; the walkable grid itself never changes.
export function caveDistanceField(map,tile=64){
  const step=tile/4,pad=tile*3,w=map[0].length*4+25,h=map.length*4+25,field=new Float32Array(w*h);
  const recalc=(i,j,grid)=>{
    const x=i*step-pad,y=j*step-pad,open=caveFloor(grid,x+.001,y+.001,tile),col=Math.floor(x/tile),row=Math.floor(y/tile);
    let distance=tile*3;
    for(let b=row-3;b<=row+3;b++)for(let a=col-3;a<=col+3;a++){
      if(caveFloor(grid,(a+.5)*tile,(b+.5)*tile,tile)===open)continue;
      distance=Math.min(distance,distToRect(x,y,a,b,tile));
    }
    field[j*w+i]=open?distance:-distance;
  };
  for(let j=0;j<h;j++)for(let i=0;i<w;i++)recalc(i,j,map);
  const sample=(x,y)=>{
    const u=(x+pad)/step,v=(y+pad)/step;
    const i=Math.floor(u),j=Math.floor(v);
    if(i<0||j<0||i+1>=w||j+1>=h)return -tile*3;
    return lerp(lerp(field[j*w+i],field[j*w+i+1],u-i),
      lerp(field[(j+1)*w+i],field[(j+1)*w+i+1],u-i),v-j);
  };
  // Only subgrid samples whose 7×7 neighbourhood intersects changed rock
  // can change. Overlapping edits are deduplicated.
  sample.update=(grid,changed)=>{
    const indices=new Set();
    for(const {x,y} of changed){
      const l=Math.max(0,Math.floor(((x-3)*tile+pad)/step)),r=Math.min(w-1,Math.ceil(((x+4)*tile+pad)/step));
      const t=Math.max(0,Math.floor(((y-3)*tile+pad)/step)),b=Math.min(h-1,Math.ceil(((y+4)*tile+pad)/step));
      for(let j=t;j<=b;j++)for(let i=l;i<=r;i++)indices.add(j*w+i);
    }
    for(const k of indices)recalc(k%w,Math.floor(k/w),grid);
    return indices.size;
  };
  return sample;
}
// A field of fractured basalt beyond the walkable lip. Each slab has an
// inclined face, chipped rim and dark joint. Sampling in world space keeps
// the strata registered to the cave even when entering from a different yaw.
function basaltField(width,height){
  const pitch=68,cols=Math.ceil(width/pitch)+20,rows=Math.ceil(height/39)+20;
  const sites=[];
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    sites.push({x:i+.12+hash(i,j)*.76,y:j+.12+hash(i+43,j-8)*.76,
      tone:hash(i-11,j+7)*9-4.5,tilt:hash(i+5,j+19)-.5});
  }
  return (x,y,fold,chip)=>{
    const u=x/pitch+9+fold*.72+chip*.17,v=y/39+9+fold*.65-chip*.14;
    if(u<1||v<1||u>=cols-1||v>=rows-1)return 0;
    let first=Infinity,second=Infinity,site;
    const k=Math.floor(u)+Math.floor(v)*cols;
    for(let row=k-cols;row<=k+cols;row+=cols)for(let i=row-1;i<=row+1;i++){
      const p=sites[i],dx=u-p.x,dy=v-p.y,d=dx*dx+dy*dy;
      if(d<first){second=first;first=d;site=p;}
      else if(d<second)second=d;
    }
    const gap=Math.sqrt(second)-Math.sqrt(first);
    const dx=u-site.x,dy=v-site.y;
    const plane=site.tone+dx*site.tilt*11-dy*5;
    const bevel=gap<.042?-9:gap<.13?(dx+dy<0?5:-4):0;
    return plane*.84+bevel*(.34+.66*smooth(.45+chip*2+fold));
  };
}

// Cache the directional shade of the exact 32-unit surface triangles.
// A facet only becomes visible on a genuine slope; level ground never
// gains a decorative checkerboard or artificial elevation line.
export function caveSlopeFacets(relief,step=32){
  const cols=Math.ceil(relief.width/step),rows=Math.ceil(relief.heightUnits/step),values=new Float32Array(cols*rows*2);
  const shade=(dx,dy)=>{
    const grade=Math.hypot(dx,dy),weight=smooth((grade-.035)/.14);
    return weight*clamp((dx*.75+dy)*38,-10,10);
  };
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    const x=i*step,y=j*step,a=relief.height(x,y),b=relief.height(x+step,y),c=relief.height(x+step,y+step),d=relief.height(x,y+step),k=(j*cols+i)*2;
    values[k]=shade((b-a)/step,(c-b)/step);
    values[k+1]=shade((c-d)/step,(d-a)/step);
  }
  const averaged=new Float32Array(cols*rows);for(let i=0;i<averaged.length;i++)averaged[i]=(values[i*2]+values[i*2+1])*.5;
  return (x,y)=>x<0||y<0||x>=relief.width||y>=relief.heightUnits?0:sampleCaveRough(averaged,cols,rows,x,y,step);
}

// Very dark, world-locked variation behind the visible wall shoulder. This
// is a solid geological mass, not textured walkable floor or a fog rectangle.
// Sample at low resolution so even a cold cave material bake stays bounded.
function bedrockField(width,height){
 const step=96,pad=864,cols=Math.ceil((width+2*pad)/step)+1,rows=Math.ceil((height+2*pad)/step)+1,data=new Float32Array(cols*rows);
 for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
  const x=i*step-pad,y=j*step-pad;
  data[j*cols+i]=noise(x/245+17,y/194-11)*4.8+noise(x/420-3,y/310+9)*2.6;
 }
 return (x,y)=>{const a=clamp((x+pad)/step,0,cols-1),b=clamp((y+pad)/step,0,rows-1),i=Math.floor(a),j=Math.floor(b),u=a-i,v=b-j,ii=Math.min(cols-1,i+1),jj=Math.min(rows-1,j+1);return lerp(lerp(data[j*cols+i],data[j*cols+ii],u),lerp(data[jj*cols+i],data[jj*cols+ii],u),v);};
}
// The first ramp samples the same physical surface palette at its lip.
 // Bake only a small bounded lookup lattice, not a second full ground atlas.
function entrancePalette(layout){
 const blend=layout.surfaceBlend;if(!blend)return null;
 const step=16,x0=layout.upper.x-160,y0=layout.upper.y-272,cols=21,rows=21,colors=new Float32Array(cols*rows*3);
 withTerrain(blend.terrain,()=>{for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
  const c=terrainMaterialColor(x0+i*step+blend.offset.x,y0+j*step+blend.offset.y),k=(j*cols+i)*3;colors[k]=c>>16&255;colors[k+1]=c>>8&255;colors[k+2]=c&255;
 }});
 return (x,y)=>{const u=clamp((x-x0)/step,0,cols-1),v=clamp((y-y0)/step,0,rows-1),i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j,ii=Math.min(cols-1,i+1),jj=Math.min(rows-1,j+1);return [0,1,2].map(c=>lerp(lerp(colors[(j*cols+i)*3+c],colors[(j*cols+ii)*3+c],a),lerp(colors[(jj*cols+i)*3+c],colors[(jj*cols+ii)*3+c],a),b));};
}
const materialStatic=new WeakMap();
export function caveMaterialSampler(layout,map,tile,params,distance=caveDistanceField(map,tile)){
 const height=layout.relief.height,sector=layout.sector??1,tint=caveStratum(sector).tint;
 const previous=layout.passage?(sector===1?[0,0,0]:caveStratum(sector-1).tint):null;
 let cache=materialStatic.get(layout);
 if(!cache){cache={basalt:basaltField(map[0].length*tile,map.length*tile),facet:caveSlopeFacets(layout.relief),bedrock:bedrockField(layout.relief.width,layout.relief.heightUnits),habitat:sector>1?caveRoomPalette(layout):null,entrance:entrancePalette(layout)};materialStatic.set(layout,cache);}
 const {basalt,facet,bedrock,habitat,entrance}=cache;
 const {x0,y0,sampleStep,c:cos,s}=params,sin=-s,sqrt2=Math.SQRT2;
 return (i,j,pixels,k)=>{
    const sy=y0+(j+.5)*sampleStep,gy=sy*sqrt2,sx=x0+(i+.5)*sampleStep,x=sx*cos-gy*sin,y=sx*sin+gy*cos;
    const open=caveFloor(map,x,y,tile),d=Math.abs(distance(x,y));
    // The shell formula is exactly constant once its two attenuation
    // ranges reach zero. The new outer bedrock envelope need not evaluate
    // detailed height/noise for millions of dark texels.
    if(!open&&d>=132){
      const shade=bedrock(x,y);
      pixels[k]=16+tint[0]*.42+shade*.75;
      pixels[k+1]=15+tint[1]*.42+shade*.78;
      pixels[k+2]=24+tint[2]*.42+shade;
      pixels[k+3]=255;return;
    }
        const macro=noise(x/132,y/119),stone=noise(x/35+13,y/30-9),grain=hash(i,j)-.5;
        const z=height(x,y),cool=1-smooth((z+24)/46);
        let r,g,b;
        if(open){
          // Clear walkable floor: broad height shading, a narrow foot shadow,
          // and continuous natural mineral texture.
          const wallShadow=1-smooth(d/29);
          const dx=height(x+20,y)-height(x-20,y),dy=height(x,y+20)-height(x,y-20);
          const around=(height(x+32,y)+height(x-32,y)+height(x,y+32)+height(x,y-32))*.25;
          const light=clamp(dx*2.7+dy*3.1,-34,36)+facet(x,y)*.84+clamp((z-around)*3,-11,11)+z*.68;
          const grit=stone>.13&&macro>-.08?(grain>.45?9:grain<-.46?-5:0):0;
          // Small broken outcrops following actual elevation, visible only
          // on slopes: not a grid or a repeating contour-map overlay.
          const slope=Math.hypot(dx,dy)/40;
          const level=(z+macro*2.7)/13,step=level-Math.floor(level);
          const chips=smooth((slope-.07)/.16)*smooth((stone+.14)/.21);
          const stratum=chips*(step<.064?-10:step<.145?5:0);
          const texture=macro*7+stone*6+grain*5+grit+stratum;
          const rawTone=texture+light-wallShadow*14;
          // Compress extremes instead of crushing the rock texture to black.
          const tone=rawTone<0?27*Math.tanh(rawTone/43):42*Math.tanh(rawTone/44);
          const seams=(Math.abs(Math.sin((x+y*.52)/27+macro*4))<.042&&stone>.06)?-5:0;
          // Cool shaded basins contrast with warmer, visibly raised shelves.
          // Elevation tint is independent of camera yaw, slope lighting uses
          // the real world gradient, and striation vanishes on level ground.
          r=72-cool*13+tone+seams;g=63+cool*3+tone+seams;b=71+cool*6+tone+seams;
        }else{
          // Outside is the solid, unwalkable shell, not a second floor.
          // Only the fractured shoulders nearest the cliff rim catch light.
          // Texture disappears into the solid mass instead of tiling the void.
          const near=1-smooth((d-12+macro*25)/105);
          const edge=Math.min(x,y,map[0].length*tile-x,map.length*tile-y);
          const fade=smooth((edge+356)/260);
          const rock=near>0?basalt(x,y,macro,stone):0;
          const pressure=1-smooth((d-24+macro*20)/48);
          const tone=near*(macro*4+stone*3+grain*2+rock*.54);
          const mass=bedrock(x,y)*(1-near*.6);
          r=16+fade*(near*11+pressure*3+tone)+mass*.75;
          g=15+fade*(near*10+pressure*3+tone)+mass*.78;
          b=24+fade*(near*12+pressure*3+tone)+mass;
        }
        // Secondary strata have distinct mineral hues while retaining the same relief lightness.
        if(previous){
          const t=smooth((layout.upper.y-12-y)/(layout.upper.y-layout.lower.y-24)),amount=open?1:.44;
          r+=lerp(previous[0],tint[0],t)*amount;
          g+=lerp(previous[1],tint[1],t)*amount;
          b+=lerp(previous[2],tint[2],t)*amount;
        }else if(sector>1){const amount=open?1:.44;r+=tint[0]*amount;g+=tint[1]*amount;b+=tint[2]*amount;}
        if(entrance&&open){const amount=smooth((layout.upper.y-12-y)/300);if(amount<1){const surface=entrance(x,y);r=lerp(surface[0],r,amount);g=lerp(surface[1],g,amount);b=lerp(surface[2],b,amount);}}
        if(habitat&&open){const hx=Math.floor(x/habitat.step),hy=Math.floor(y/habitat.step);if(hx>=0&&hy>=0&&hx<habitat.cols&&hy<habitat.rows){const q=(hy*habitat.cols+hx)*3;r+=habitat.field[q];g+=habitat.field[q+1];b+=habitat.field[q+2];}}
    pixels[k]=r;pixels[k+1]=g;pixels[k+2]=b;pixels[k+3]=255;
 };
}
// The full material bake is pure CPU work: it can run on a worker while
// the adjoining physical corridor is being traversed. Both paths use the
// identical geological palette, fine texture and real relief.
export function caveMaterialPlan(layout,map,tile){
 const corners=footprint(0,0,map[0].length*tile,map.length*tile);
 const x0=Math.floor(Math.min(...corners.map(p=>p.x)))-850,y0=Math.floor(Math.min(...corners.map(p=>p.y)))-700;
 const x1=Math.ceil(Math.max(...corners.map(p=>p.x)))+850,y1=Math.ceil(Math.max(...corners.map(p=>p.y)))+700;
 const step=PIXEL_SIZE,sampleStep=3.2,w=Math.ceil((x1-x0)/step),h=Math.ceil((y1-y0)/step),bw=Math.ceil((x1-x0)/sampleStep),bh=Math.ceil((y1-y0)/sampleStep);
 let seed=0;for(const row of layout.grid)for(const ch of row)seed=(Math.imul(seed,31)+ch.charCodeAt(0))|0;
 let visualSeed=0;for(const row of map)for(const ch of row)visualSeed=(Math.imul(visualSeed,31)+ch.charCodeAt(0))|0;
 return {x0,y0,step,sampleStep,w,h,bw,bh,seed,visualSeed,yaw:cameraSettings.yaw,params:{x0,y0,sampleStep,...basis()}};
}
export function bakeCaveMaterialData(layout,map,tile,plan=caveMaterialPlan(layout,map,tile),distance=caveDistanceField(map,tile)){
 const {x0,y0,step,sampleStep,w,h,bw,bh,seed,params}=plan,pixels=new Uint8ClampedArray(bw*bh*4),sample=caveMaterialSampler(layout,map,tile,params,distance);
 for(let j=0;j<bh;j++)for(let i=0;i<bw;i++)sample(i,j,pixels,(j*bw+i)*4);
 const fine=materialRegion(pixels,bw,bh,0,0,w,h,sampleStep/step),material={layout:{...layout,grid:map},seed,x0,y0,step,basePixels:pixels,baseWidth:bw,baseHeight:bh,sampleStep,c:params.c,s:params.s,tilt:params.tilt};
 applyCaveStoneMaterial(fine,w,h,material);bakeCaveStoneChips(fine,w,h,material);bakeCaveVentFissures(fine,w,h,material);
 return {plan,basePixels:pixels,finePixels:fine};
}
const materialTextureKey=(scene,layout,map,yaw)=>'ash-cave-material-v25-'+scene.sys.settings.key+'-'+caveRegionKey(layout,map,yaw);
const materialUploads=new WeakMap(),UPLOAD_ROWS=128;
function registerUploaded(scene,upload,layout,map){
 const {data,plan,tex,key,logical,cache}=upload,{x0,y0,step,sampleStep,w,h,bw,bh,seed,params}=plan,pixels=data.basePixels;
 const material={layout:{...layout,grid:map},seed,x0,y0,step,basePixels:pixels,baseWidth:bw,baseHeight:bh,sampleStep,c:params.c,s:params.s,tilt:params.tilt};
 const g={tex,ctx:tex.context,pixels,material,params,map,tile:64,w,h,bw,bh,distance:caveDistanceField(map,64)};
 const entry=cache.store(logical,key,g,pixels.byteLength+2*data.finePixels.byteLength);g.cacheEntry=entry;g.cache=cache;
 g.preuploadProfile={workerMs:data.workerMs,uploadMs:upload.totalMs,largestSliceMs:upload.largestMs,bytes:upload.bytes,slices:upload.slices,finishMs:upload.finishMs??0,modes:upload.modes,cache:cache.info};
 cache.release(entry);materialUploads.delete(scene.textures);return entry;
}
export function pumpCaveRenderPreparation(scene,layout,map,yaw=cameraSettings.yaw){
 if(!scene.textures||!layout)return false;
 const cache=caveRenderCache(scene.textures),logical=materialTextureKey(scene,layout,map,yaw);
 if(cache.canReuse(logical))return true;
 let upload=materialUploads.get(scene.textures);
 if(upload&&upload.logical!==logical){if(scene.textures.exists(upload.key))scene.textures.remove(upload.key);materialUploads.delete(scene.textures);upload=null;}
 if(!upload){
  const plan=caveMaterialPlan(layout,map,64),data=takePreparedCaveRegion(layout,map,plan);if(!data)return false;
  const start=performance.now(),key=cache.key(logical),tex=scene.textures.createCanvas(key,plan.w,plan.h);
  if(!tex)return false;tex.setFilter(1);
  upload={logical,key,tex,plan,data,cache,next:0,totalMs:performance.now()-start,largestMs:performance.now()-start,bytes:0,slices:0,modes:{}};materialUploads.set(scene.textures,upload);
 }
 const start=performance.now(),r=uploadCaveMaterialRows(scene.game?.renderer,upload.tex,upload.data.finePixels,upload.plan.w,upload.plan.h,upload.next,UPLOAD_ROWS);
 const ms=performance.now()-start;upload.next=r.next;upload.totalMs+=ms;upload.largestMs=Math.max(upload.largestMs,ms);upload.bytes+=r.bytes;upload.slices++;upload.modes[r.mode]=(upload.modes[r.mode]??0)+1;
 if(upload.next>=upload.plan.h)registerUploaded(scene,upload,layout,map);
 return true;
}
function finishCaveRenderPreparation(scene,logical,layout,map){
 const upload=materialUploads.get(scene.textures);if(!upload||upload.logical!==logical)return;
 const start=performance.now(),r=uploadCaveMaterialRows(scene.game?.renderer,upload.tex,upload.data.finePixels,upload.plan.w,upload.plan.h,upload.next,upload.plan.h-upload.next);
 upload.finishMs=performance.now()-start;upload.totalMs+=upload.finishMs;upload.largestMs=Math.max(upload.largestMs,upload.finishMs);upload.bytes+=r.bytes;upload.slices++;upload.modes[r.mode]=(upload.modes[r.mode]??0)+1;upload.next=r.next;
 registerUploaded(scene,upload,layout,map);
}
export function hasCaveRenderMaterial(scene,layout,map,yaw=cameraSettings.yaw){
 return !!scene.textures&&caveRenderCache(scene.textures).canReuse(materialTextureKey(scene,layout,map,yaw));
}
export function paintCaveMaterial(scene,map,tile){
 const started=performance.now(),plan=caveMaterialPlan(scene.layout,map,tile),{x0,y0,step,sampleStep,w,h,bw,bh,seed,params}=plan;
 const cache=caveRenderCache(scene.textures),logical=materialTextureKey(scene,scene.layout,map,plan.yaw);
 finishCaveRenderPreparation(scene,logical,scene.layout,map);
 let entry=cache.take(logical);
 if(entry&&!scene.textures.exists(entry.key)){cache.dirty(entry);cache.release(entry);entry=null;}
 if(entry){
  const g=entry.data;g.map=map;g.material={...g.material,layout:{...scene.layout,grid:map}};g.version=(g.version??0)+1;g.prepared=null;g.pendingPreparation=null;
  scene.caveGroundMaterial=g;scene.lastRegionPreparation={usedPrepared:!!g.preuploadProfile,reusedTexture:true,preupload:g.preuploadProfile??null,mainMs:performance.now()-started,bytes:entry.bytes};
 }else{
  const key=cache.key(logical),tex=scene.textures.createCanvas(key,w,h),ctx=tex.context,distance=caveDistanceField(map,tile);
  const prepared=takePreparedCaveRegion(scene.layout,map,plan),data=prepared??bakeCaveMaterialData(scene.layout,map,tile,plan,distance),pixels=data.basePixels;
  const fine=ctx.createImageData(w,h);fine.data.set(data.finePixels);ctx.putImageData(fine,0,0);
  const material={layout:{...scene.layout,grid:map},seed,x0,y0,step,basePixels:pixels,baseWidth:bw,baseHeight:bh,sampleStep,c:params.c,s:params.s,tilt:params.tilt};
  tex.refresh();tex.setFilter(1);
  const g={tex,ctx,pixels,material,params,map,tile,w,h,bw,bh,distance};entry=cache.store(logical,key,g,pixels.byteLength+2*data.finePixels.byteLength);g.cacheEntry=entry;g.cache=cache;
  scene.caveGroundMaterial=g;scene.lastRegionPreparation={usedPrepared:Boolean(prepared),reusedTexture:false,workerMs:prepared?.workerMs??null,mainMs:performance.now()-started,bytes:entry.bytes};
 }
 const image=scene.add.image(x0,y0,entry.key).setOrigin(0).setScale(step).setDepth(-12);
 image.once('destroy',()=>cache.release(entry));

 const l=scene.layout,seams=l.passage
   ?[{x:l.upper.x,y:l.upper.y-12},{x:l.lower.x,y:l.lower.y+12}]
   :[{x:l.exit.x,y:l.exit.y-12},shaftSite(l)];
 return scene.floorMesh=groundMesh(image,map[0].length*tile,map.length*tile,l.relief,undefined,{seams});
}

// A single existing texture is patched only around newly excavated tiles.
// The same procedural material sampler paints both original and newly exposed
// terrain, including the surrounding unwalkable shell and real wall shadows.
// No dark overlay, revealed rectangle, or full scene regeneration.
export function computeCaveGroundPatch(layout,newMap,g,changed){
 const started=performance.now(),profile={};
 const {params,material,pixels,bw,bh,tile}=g,{c,s,tilt,x0,y0,sampleStep}=params;
 const xMin=Math.min(...changed.map(p=>p.x*tile))-176,xMax=Math.max(...changed.map(p=>(p.x+1)*tile))+176;
 const yMin=Math.min(...changed.map(p=>p.y*tile))-176,yMax=Math.max(...changed.map(p=>(p.y+1)*tile))+176;
 const points=[[xMin,yMin],[xMax,yMin],[xMax,yMax],[xMin,yMax]].map(([x,y])=>({x:x*c-y*s,y:(x*s+y*c)*tilt}));
 const left=clamp(Math.floor((Math.min(...points.map(p=>p.x))-x0)/sampleStep)-2,0,bw-1),right=clamp(Math.ceil((Math.max(...points.map(p=>p.x))-x0)/sampleStep)+2,1,bw);
 const top=clamp(Math.floor((Math.min(...points.map(p=>p.y))-y0)/sampleStep)-2,0,bh-1),bottom=clamp(Math.ceil((Math.max(...points.map(p=>p.y))-y0)/sampleStep)+2,1,bh);
 g.distance.update(newMap,changed);profile.distance=performance.now()-started;const sample=caveMaterialSampler(layout,newMap,tile,params,g.distance);
 for(let j=top;j<bottom;j++)for(let i=left;i<right;i++)sample(i,j,pixels,(j*bw+i)*4);
 profile.base=performance.now()-started-profile.distance;
 const ratio=sampleStep/material.step;
 const a=Math.max(0,Math.floor(left*ratio)),b=Math.max(0,Math.floor(top*ratio)),w=Math.min(g.w-a,Math.ceil(right*ratio)-a),h=Math.min(g.h-b,Math.ceil(bottom*ratio)-b);
 const fine={width:w,height:h,data:new Uint8ClampedArray(w*h*4)},patchX0=material.x0+a*material.step,patchY0=material.y0+b*material.step;
 materialRegion(pixels,bw,bh,a,b,w,h,ratio,fine.data);
 profile.upsample=performance.now()-started-profile.distance-profile.base;
 const inverse=(u,v)=>({x:u*c+(v/tilt)*s,y:(v/tilt)*c-u*s});
 const world=[inverse(patchX0,patchY0),inverse(patchX0+w*material.step,patchY0),inverse(patchX0,patchY0+h*material.step),inverse(patchX0+w*material.step,patchY0+h*material.step)];
 const worldBounds={left:Math.min(...world.map(p=>p.x))-4,right:Math.max(...world.map(p=>p.x))+4,top:Math.min(...world.map(p=>p.y))-4,bottom:Math.max(...world.map(p=>p.y))+4};
 const updated={...material,layout:{...layout,grid:newMap},patchX0,patchY0,worldBounds};
 applyCaveStoneMaterial(fine.data,w,h,updated);
 const local={...updated,x0:patchX0,y0:patchY0};
 bakeCaveStoneChips(fine.data,w,h,local);bakeCaveVentFissures(fine.data,w,h,local);
 profile.detail=performance.now()-started-profile.distance-profile.base-profile.upsample;
 return {a,b,w,h,left,top,right,bottom,data:fine.data,updated,profile};
}
export function patchCaveGroundMaterial(scene,newMap){
 const started=performance.now(),g=scene.caveGroundMaterial;if(!g)return;
 const changed=[];
 for(let y=0;y<newMap.length;y++)for(let x=0;x<newMap[y].length;x++)if(g.map[y][x]!==newMap[y][x])changed.push({x,y});
 if(!changed.length)return;
 g.cache?.dirty(g.cacheEntry);
 const cols=newMap[0].length,id=changed.length===1?changed[0].y*cols+changed[0].x:-1,key=changed.map(p=>p.y*cols+p.x+':'+newMap[p.y][p.x]).join(',');
 let result,profile;
 if(g.prepared&&g.prepared.version===(g.version??0)&&(g.prepared.key===key||g.prepared.key===undefined&&g.prepared.id===id)){
  result=g.prepared.result;profile={prepared:true,workerMs:result.workerMs,...result.profile};
  const distStart=performance.now();g.distance.update(newMap,changed);profile.distance=performance.now()-distStart;
  const {left,top,right,bottom,low}=result,width=(right-left)*4;
  for(let y=top;y<bottom;y++)g.pixels.set(low.subarray((y-top)*width,(y-top+1)*width),(y*g.bw+left)*4);
  result.updated={...g.material,layout:{...scene.layout,grid:newMap}};
 }else{result=computeCaveGroundPatch(scene.layout,newMap,g,changed);profile={prepared:false,...result.profile};}
 const {a,b,w,h,data,updated}=result;
 const fine=g.ctx.createImageData(w,h);fine.data.set(data);
 const uploadStart=performance.now();g.ctx.putImageData(fine,a,b);profile.canvasWrite=performance.now()-uploadStart;profile.mode=uploadOpaqueRegion(scene.game?.renderer,g.tex,fine,a,b);profile.upload=performance.now()-uploadStart-profile.canvasWrite;
 g.map=newMap;g.material=updated;g.version=(g.version??0)+1;g.prepared=null;g.pendingPreparation=null;
 scene.lastExcavationMaterialMs=performance.now()-started;scene.lastExcavationMaterialProfile=profile;
}
// Every exposed tile edge belongs to a continuous oriented contour. At a
// corner, both neighbouring edges share the *same* bevel and cap vertices.
const contours=new WeakMap();
// Each layout owns one world-space mesh. Only the screen coordinates are mutable.
export function caveWallContours(map,tile=64,relief){
  let mesh=contours.get(map);
  if(!mesh||mesh.tile!==tile||mesh.relief!==relief){
    const points=[];
    mesh={tile,relief,points,loops:buildContours(map,tile,relief,points)};
    contours.set(map,mesh);
  }
  const {c,s,tilt}=basis();
  for(const p of mesh.points){
    p.x=p.wx*c-p.wy*s;
    p.y=(p.wx*s+p.wy*c)*tilt-p.z;
  }
  for(const loop of mesh.loops)for(const e of loop)e.front=e.n[0]*s+e.n[1]*c>0;
  return mesh.loops;
}
function buildContours(map,tile,relief,points){
  const edges=[],starts=new Map(),normal=[[0,-1],[1,0],[0,1],[-1,0]];
  const key=(x,y)=>x+','+y;
  const open=(x,y)=>!!map[y]?.[x]&&map[y][x]!=='#';
  for(let y=0;y<map.length;y++)for(let x=0;x<map[y].length;x++){
    if(!open(x,y))continue;
    const points=[[x,y],[x+1,y],[x+1,y+1],[x,y+1]];
    for(let d=0;d<4;d++){
      if(open(x+normal[d][0],y+normal[d][1]))continue;
      const a=points[d],b=points[(d+1)%4],edge={a,b,d,n:normal[d],id:edges.length,rockCol:x+normal[d][0],rockRow:y+normal[d][1]};
      edges.push(edge);const k=key(...a);if(!starts.has(k))starts.set(k,[]);starts.get(k).push(edge);
    }
  }
  const visited=new Set(),loops=[];
  for(const first of edges){
    if(visited.has(first.id))continue;
    const loop=[];let edge=first;
    while(edge&&!visited.has(edge.id)){
      visited.add(edge.id);loop.push(edge);
      const candidates=starts.get(key(...edge.b))??[];
      // Right turn first at a diagonal touch, keeping separate cave rooms separate.
      const preference=[(edge.d+1)%4,edge.d,(edge.d+3)%4,(edge.d+2)%4];
      edge=preference.map(d=>candidates.find(e=>e.d===d&&(!visited.has(e.id)||e.id===first.id))).find(Boolean);
    }
    if(loop.length&&loop[loop.length-1].b[0]===first.a[0]&&loop[loop.length-1].b[1]===first.a[1])loops.push(loop);
  }
  return loops.map(loop=>{
    const vertex=(x,y,nx,ny,taper=1)=>{
      const wx=x*tile,wy=y*tile,corner=nx!==0&&ny!==0;
      const length=Math.hypot(nx,ny)||1;nx/=length;ny/=length;
      const rough=corner?noise(x*.85+3,y*.85-2)*.4:lerp(noise(x*.85+3,y*.85-2)*.4,hash(Math.round(x*13)+10,Math.round(y*13)-7)-.5,taper),fold=noise(x*.8-11,y*.8+5);
      // A restrained, slow-changing profile, not one random peak per tile.
      const z=42+fold*27+rough*14;
      // Taper both bevel and cap into a shared compact corner. A wide cap at a turn
      // can project across the neighbouring face as a dark triangular spike.
      const reach=lerp(5,clamp(13+noise(x*.95-3,y*.95+17)*12+rough*7,9,18),corner?0:taper);
      const ground=relief?.height(wx,wy)??0;
      const p=(r,h)=>{
        const point={wx:wx+nx*r,wy:wy+ny*r,z:ground+h,x:0,y:0};
        points.push(point);
        return point;
      };
      return {corner,foot:p(0,0),lower:p(reach*.22,z*(.19+rough*.13)),mid:p(reach*.57,z*(.55+fold*.21)),ledge:p(reach,z),cap:p(reach+(corner?0.8:lerp(.8,6+rough*3,taper)),z+(corner?0:1.5*taper)),cold:1-smooth((ground+24)/46)};
    };
    const vertices=loop.map((e,i)=>{
      const prev=loop[(i+loop.length-1)%loop.length];
      // Axis-aligned miter of the two outer edge normals; bounded to one tile.
      return vertex(e.a[0],e.a[1],(prev.n[0]+e.n[0])/((prev.n[0]===e.n[0]&&prev.n[1]===e.n[1])?2:1),(prev.n[1]+e.n[1])/((prev.n[0]===e.n[0]&&prev.n[1]===e.n[1])?2:1));
    });
    return loop.map((e,i)=>{
      const a=vertices[i],b=vertices[(i+1)%vertices.length];
      const samples=[a,...[.16,.33,.50,.67,.84].map(t=>{
        const fade=Math.min(a.corner?smooth(t/.48):1,b.corner?smooth((1-t)/.48):1);
        return vertex(lerp(e.a[0],e.b[0],t),lerp(e.a[1],e.b[1],t),...e.n,fade);
      }),b];
      return {...e,samples,front:false};
    });
  });
}
const pointInPolygon=(x,y,poly)=>{
  let inside=false;
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const a=poly[i],b=poly[j];
    if((a.y>y)!==(b.y>y)&&x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x)inside=!inside;
  }
  return inside;
};
function caveWallPolygons(samples,portal=false){
  const out=[];
  for(let i=0;i<samples.length-1;i++){
    if(portal&&i>=1&&i<=4)continue;
    const a=samples[i],b=samples[i+1];
    out.push([a.foot,b.foot,b.lower,a.lower],[a.lower,b.lower,b.mid,a.mid],[a.mid,b.mid,b.ledge,a.ledge],[a.ledge,b.ledge,b.cap,a.cap]);
  }
  return out;
}
// These colors and material marks are defined in world space. Only the
// coordinates move with the camera; their noise/hash/palette need not be
// generated again for every intermediary projection.
const wallStyles=new WeakMap();
function wallStyle(edge){
  let style=wallStyles.get(edge.samples);if(style)return style;
  const vs=edge.samples,cold=vs.reduce((sum,v)=>sum+v.cold,0)/vs.length,light=edge.n[0]*3+edge.n[1]*5;
  const wx=edge.a[0]*64,wy=edge.a[1]*64,baseTone=noise(wx/95,wy/82)*7+vs[3].foot.z*.1;
  const shift=caveStratum(edge.paletteSector??1).tint.map(n=>Math.round(n*.72));
  const palette=shade=>rgb(53-cold*5+baseTone+light+shade+shift[0],49+cold*7+baseTone+light+shade+shift[1],62+cold*5+baseTone+light+shade+shift[2]);
  const planes=new Map(),details=[];
  for(const [shade,variance] of [[3,10],[-23,9],[-7,13],[8,17]])planes.set(shade,vs.slice(1).map((v,i)=>{
    const a=vs[i],x=(a.foot.wx+v.foot.wx)/2,y=(a.foot.wy+v.foot.wy)/2;
    return palette(shade+noise(x/39+shade,y/37-shade)*variance*.82+(hash(wx+i*13,wy+edge.d*71)-.5)*variance*.38);
  }));
  for(let i=0;i<vs.length-1;i++){
    const t=noise((wx+i*5)/31+3,wy/26-9)*11;
    const stone=shade=>palette(t+shade);
    const bedding=vs.slice(i,i+2).map(p=>[.32+.17*noise(p.foot.wx/81,p.foot.wy/77),.69+.14*noise(p.foot.wx/64+11,p.foot.wy/58-7)]);
    details.push({bedding,v:hash(wx+i,wy+edge.d),dark:stone(-16),light:stone(17),edge:stone(24),trace:stone(10),foot:stone(-22),seam:stone(-18),seamLight:stone(15),
      chips:[0,1].map(k=>({u:hash(wx+i+k*17,wy-7),v:hash(wy+k*19,wx+i+51),color:stone(k%3?-9:9)}))});
  }
  style={palette,planes,details};wallStyles.set(edge.samples,style);return style;
}
// Draw the same actual connected rock face used by the local cave, translated
// to the adjoining region's physical world address.
const isCavePortalEdge=(layout,map,edge)=>(edge.d===2&&map[edge.a[1]-1]?.[edge.b[0]]==='e')||(layout.passage&&edge.d===0&&map[edge.a[1]]?.[edge.a[0]]==='e');
export function paintSeamWallBrush(brush,layout,edge,translation,alpha=1){
 const faded=Object.create(brush);
 faded.fillStyle=function(color,opacity=1){return PixelBrush.prototype.fillStyle.call(this,color,opacity*alpha);};
 paintConnectedWall(faded,{...edge,geology:wallGeology(layout,edge.rockRow*layout.grid[0].length+edge.rockCol),paletteSector:layout.sector??1,portal:isCavePortalEdge(layout,layout.grid,edge)},{x:-translation.x,y:-translation.y});
}
function paintConnectedWall(brush,edge,offset){
  const vs=edge.samples,origin=offset??{x:0,y:0};
  const local=p=>({x:p.x-origin.x,y:p.y-origin.y});
  const poly=(...ps)=>brush.fillPoints(ps.map(local),true);
  const line=(a,b)=>{a=local(a);b=local(b);brush.lineBetween(a.x,a.y,b.x,b.y);};
  const {palette,planes,details}=wallStyle(edge);
  // Rock is made of broad angular planes. Draw every plane of a given
  // elevation together, so no face overlaps a neighbour's cap at a joint.
  const band=(lower,upper,shade,variance=8)=>{
    for(let i=0;i<vs.length-1;i++){
      if(edge.portal&&i>=1&&i<=4)continue;
      const a=vs[i],b=vs[i+1];
      brush.fillStyle(planes.get(shade)[i]);
      poly(a[lower],b[lower],b[upper],a[upper]);
    }
  };
  if(!edge.front)band('ledge','cap',3,10);
  band('foot','lower',-23,9);band('lower','mid',-7,13);band('mid','ledge',8,17);
  if(edge.front)band('ledge','cap',3,10);
  for(let i=0;i<vs.length-1;i++){
    if(edge.portal&&i>=1&&i<=4)continue;
    const a=vs[i],b=vs[i+1];
    const detail=details[i],v=detail.v;
    // Fractured ledges and shadowed channels, subdued and varied in size.
    brush.fillStyle(detail.dark,.42);poly(a.lower,b.lower,b.mid);
    brush.fillStyle(detail.light,.47);poly(a.mid,b.ledge,a.ledge);
    brush.lineStyle(1.6,detail.edge,.58);line(a.ledge,b.ledge);
    const between=(p,q,t)=>({x:lerp(p.x,q.x,t),y:lerp(p.y,q.y,t)});
    // Thin irregular bedding is genuinely aligned across neighboring
    // columns in world coordinates. Discontinuous fragments avoid a brick
    // pattern and remain visible without redrawing geometry every frame.
    for(let k=0;k<2;k++){
      const u=between(a.lower,a.ledge,detail.bedding[0][k]),w=between(b.lower,b.ledge,detail.bedding[1][k]);
      const from=.07+detail.v*.13,to=.73+detail.v*.2,p=between(u,w,from),q=between(u,w,to);
      if(detail.v>(k===0?.12:.43)){
        brush.lineStyle(1.6,detail.seam,.52);line(p,q);
        brush.lineStyle(1.2,detail.seamLight,.30);line({x:p.x,y:p.y-1.6},{x:q.x,y:q.y-1.6});
      }
    }
    // Short, oblique shale traces and small chips, deliberately discontinuous.
    if(v>.52){
      const p=between(a.mid,b.mid,.12+v*.17),q=between(a.mid,b.mid,.68);
      brush.lineStyle(1.6,detail.trace,.55);line(p,{x:q.x,y:q.y-1.6});
    }
    if(v>.88){
      const p=between(a.ledge,b.ledge,.35),q=between(a.lower,b.lower,.56);
      const m=between(p,q,.50);
      brush.lineStyle(1.5,detail.dark,.65);line(p,{x:m.x+2,y:m.y});line({x:m.x+2,y:m.y},q);
    }
    for(let k=0;k<2;k++){
      const {u,v,color}=detail.chips[k];
      const p=between(between(a.lower,b.lower,u),between(a.ledge,b.ledge,u),v);
      const f=local(p);
      brush.fillStyle(color,.43).fillRect(f.x,f.y,1.6+(k%2)*1.6,1.6);
    }
    brush.lineStyle(2.4,detail.foot,.48);line(a.foot,b.foot);
    // Bedding follows the contour, with a broken highlight over its dark seam.
    if(v>.25){
      brush.lineStyle(2,detail.seam,.65);line(a.mid,b.mid);
      brush.lineStyle(1.6,detail.seamLight,.6);
      line(between(a.mid,a.ledge,.12),between(b.mid,b.ledge,.12));
    }
  }
  // Mineralization is painted into the rock faces themselves. Subtle
  // angular inclusions follow the strata; no floating beacon or grid overlay.
  if(edge.geology&&!edge.portal){
    const c=edge.geology.color,shade=(factor)=>rgb((c>>16)*factor,((c>>8)&255)*factor,(c&255)*factor);
    for(let i=0;i<vs.length-1;i++){
      const a=vs[i],b=vs[i+1],n=hash(edge.rockCol*13+i*7,edge.rockRow*19+edge.d);
      if(n<.29)continue;
      const at=(u,v)=>({x:lerp(lerp(a.lower.x,b.lower.x,u),lerp(a.ledge.x,b.ledge.x,u),v),
        y:lerp(lerp(a.lower.y,b.lower.y,u),lerp(a.ledge.y,b.ledge.y,u),v)});
      const mid=.30+.36*n,low=.16+(i%3)*.08;
      brush.fillStyle(shade(.48),.82);poly(at(.02,mid-low),at(.24,mid+low*.8),at(.79,mid+low),at(.94,mid-low*.5),at(.47,mid-.08));
      brush.fillStyle(shade(.80),.65);poly(at(.20,mid-.06),at(.28,mid+low*.58),at(.75,mid+low*.78),at(.63,mid+.04));
      brush.lineStyle(1.6,shade(1),.43);line(at(.30,mid+low*.55),at(.66,mid+low*.65));
    }
  }
  if(edge.portal){
    // Leave the actual 43-unit-wide aperture open all the way through the
    // wall silhouette. Jagged side cuts retain material thickness; neither a
    // painted black door nor a top cap covers the adjoining walkable region.
    for(const [sample,index,sign] of [[vs[1],1,1],[vs[5],5,-1]]){
      const other=vs[index+sign],q=(a,b,t)=>({x:lerp(a.x,b.x,t),y:lerp(a.y,b.y,t)}),p=sample;
      brush.fillStyle(palette(-17));poly(p.foot,q(p.foot,other.foot,.19),q(p.mid,other.mid,.11),p.mid);
      brush.fillStyle(palette(1));poly(p.mid,q(p.mid,other.mid,.11),q(p.ledge,other.ledge,.17),p.ledge);
      brush.lineStyle(1.6,palette(19),.62);line(p.mid,p.ledge);
    }
  }
}
export function releaseCaveWallCache(scene){
  scene.wallPages?.return?.();scene.wallPages=null;
  scene.caveForeground=[];scene.caveWallLoops=null;scene.caveWallFocus=null;scene.caveDecorSort=null;
  const cache=scene.caveWallCache;if(!cache)return;
  for(const angle of cache.angles.values())for(const page of [...angle.pages.values(),...(angle.pending?.values()??[])]){
    if(scene.textures?.exists?.(page.key))scene.textures.remove(page.key);
  }
  scene.caveWallCache=null;
}
export function createCaveWalls(scene,_staticBrush,map,tile){
  scene.caveWallMap=map;
  releaseCaveWallCache(scene);
  scene.caveForeground=[];
  scene.caveWallCache={angles:new Map(),cycle:0,textureBytes:0,painted:0,reused:0,partialResumes:0};
  if(!scene.caveCacheCleanup&&scene.events){scene.caveCacheCleanup=true;scene.events.once('shutdown',()=>{releaseCaveWallCache(scene);scene.caveCacheCleanup=false;});}
  if(scene.cameras?.main&&scene.position){
    streamWallPages(scene,map,scene.layout.relief.project(scene.position.x,scene.position.y));
  }else{
    for(const _ of wallPages(scene,map,caveWallContours(map,tile,scene.layout.relief),true)){ /* offline bake */ }
  }
}
function wallFrame(edge,li,ei,loopLength,slot){
  const step=PIXEL_SIZE,points=edge.samples.flatMap(s=>[s.foot,s.lower,s.mid,s.ledge,s.cap]);
  const left=Math.min(...points.map(p=>p.x)),right=Math.max(...points.map(p=>p.x));
  const top=Math.min(...points.map(p=>p.y)),bottom=Math.max(...points.map(p=>p.y));
  const origin={x:Math.floor((left-4)/step)*step,y:Math.floor((top-4)/step)*step};
  // Keep the original bounds/pixel scale; compact the atlas, not the artwork.
  const width=Math.min(126,Math.ceil((right-origin.x+4)/step)),height=Math.min(104,Math.ceil((bottom-origin.y+4)/step));
  return {edge,li,ei,loopLength,slot,origin,width,height,left:left-step,right:right+step,top:top-step,bottom:bottom+step,
    depthY:Math.max(...edge.samples.map(s=>s.foot.y))+2,footline:edge.samples.map(s=>({x:s.foot.x,y:s.foot.y})),front:edge.front};
}
function applyWallPage(scene,page){
  let visibilityChanged=false;
  for(const f of page.frames){
    const old=scene.caveForeground[f.slot]?.image;if(old?.visible===false)visibilityChanged=true;
    // The texture is immutable and shared across repeated settled yaws.
    // Reusing an existing image avoids unnecessary display-list churn.
    let image=old?.setTexture?old:null;
    if(image)image.setTexture(page.key,f.id).setPosition(f.origin.x,f.origin.y).setOrigin(0).setScale(PIXEL_SIZE);
    else{image=scene.add.image(f.origin.x,f.origin.y,page.key,f.id).setOrigin(0).setScale(PIXEL_SIZE).setName('cave-wall');if(old){image.setAlpha(old.alpha);old.destroy();}}
    image.setDepth(10000+f.depthY);image.setVisible?.(true);
    scene.caveForeground[f.slot]={image,mask:f.mask,left:f.left,right:f.right,top:f.top,bottom:f.bottom,depthY:f.depthY,
      footline:f.footline,loop:f.li,index:f.ei,loopLength:f.loopLength,front:f.front};
  }
  if(visibilityChanged)scene.caveDecorSort=null;
}
function* wallPages(scene,map,loops,initial=false){
  const cache=scene.caveWallCache,yaw=wallAngleKey(cameraSettings.yaw);
  let angle=cache.angles.get(yaw);
  if(!angle){angle={pages:new Map(),pending:new Map()};cache.angles.set(yaw,angle);}
  angle.last=++cache.cycle;
  // Cardinal views plus one initial intermediate angle. Avoid an unbounded
  // cache if the camera implementation is ever given arbitrary targets.
  for(const [key,entry] of [...cache.angles].sort((a,b)=>a[1].last-b[1].last)){
    if(cache.angles.size<=5)break;if(key===yaw)continue;
    const referenced=new Set(scene.caveForeground.map(w=>w.image?.texture?.key));
    if([...entry.pages.values()].some(p=>referenced.has(p.key)))continue;
    for(const page of [...entry.pages.values(),...entry.pending.values()]){if(scene.textures.exists(page.key))scene.textures.remove(page.key);cache.textureBytes-=page.bytes;}
    cache.angles.delete(key);
  }
  const edges=loops.flatMap((loop,li)=>loop.map((edge,ei)=>({edge:{...edge,geology:map[edge.rockRow]?.[edge.rockCol]?wallGeology(scene.layout,edge.rockRow*map[0].length+edge.rockCol):null,paletteSector:scene.layout.sector??1,portal:isCavePortalEdge(scene.layout,map,edge)},li,ei,loopLength:loop.length})));
  const capacity=32,serial=scene.caveAtlasSerial=(scene.caveAtlasSerial??0)+1;
  const pageOrder=Array.from({length:Math.ceil(edges.length/capacity)},(_,i)=>i);
  if(!initial&&scene.cameraAnchor){
    // Visible pages become ready first; hidden walls keep their conservative
    // dynamic preview until the texture for that exact yaw is ready.
    const {x,y}=scene.cameraAnchor,dist=page=>{
      let best=Infinity;for(let i=page*capacity;i<Math.min(edges.length,(page+1)*capacity);i++){
        const p=edges[i].edge.samples[3].foot;best=Math.min(best,(p.x-x)**2+(p.y-y)**2);
      }return best;};
    const priorities=pageOrder.map(p=>[p,dist(p)]).sort((a,b)=>a[1]-b[1]);pageOrder.splice(0,pageOrder.length,...priorities.map(p=>p[0]));
  }
  for(const page of pageOrder){
      const cached=angle.pages.get(page);
      if(cached){applyWallPage(scene,cached);cache.reused++;if(!initial)yield;continue;}
      let pending=angle.pending.get(page);
      if(!pending){
        const batch=edges.slice(page*capacity,(page+1)*capacity).map(({edge,li,ei,loopLength},i)=>wallFrame(edge,li,ei,loopLength,page*capacity+i));
        const packed=packWallFrames(batch),key='ash-cave-walls-v10-'+scene.sys.settings.key+'-'+serial+'-'+page;
        // Hold only projected bounds for pending frames. The mutable contour
        // samples themselves must be supplied again when this yaw is revisited.
        for(const f of packed.frames)delete f.edge;
        const texture=scene.textures.createCanvas(key,packed.width,packed.height);
        pending={key,packed,texture,index:0,bytes:packed.width*packed.height*4};
        angle.pending.set(page,pending);cache.textureBytes+=pending.bytes;
      }else if(pending.index>0)cache.partialResumes++;
      const {key,packed,texture}=pending,ctx=texture.context;
      let budgetStart=performance.now(),painted=0;
      for(let index=pending.index;index<packed.frames.length;index++){
        const f=packed.frames[index],edge=edges[f.slot].edge,{origin,width,height,sx,sy}=f,step=PIXEL_SIZE;
        ctx.save();ctx.beginPath();ctx.rect(sx,sy,width,height);ctx.clip();ctx.translate(sx,sy);
        const mask={x:origin.x,y:origin.y,width,height,bits:new Uint8Array(width*height)};
        paintConnectedWall(new PixelBrush({
          fillStyle(color,alpha=1){ctx.fillStyle='#'+color.toString(16).padStart(6,'0');ctx.globalAlpha=alpha;},
          fillRect(a,b,w,h){
            const x=Math.round(a/step),y=Math.round(b/step),dx=Math.round(w/step),dy=Math.round(h/step);
            ctx.fillRect(x,y,dx,dy);
            if(ctx.globalAlpha<.8)return;
            const l=Math.max(0,x),r=Math.min(width,x+dx);
            if(r>l)for(let row=Math.max(0,y);row<Math.min(height,y+dy);row++)mask.bits.fill(1,row*width+l,row*width+r);
          },
        },step),edge,origin);
        ctx.restore();
        f.id='wall-'+index;f.mask=mask;texture.add(f.id,0,sx,sy,width,height);cache.painted++;pending.index=index+1;
        // Upload and swap only complete pages. Budget the CPU painting itself,
        // not an arbitrary number of full-sized atlas rows per frame.
        if(!initial&&index+1<packed.frames.length&&(++painted>=4||performance.now()-budgetStart>=3.0)){yield;budgetStart=performance.now();painted=0;}
      }
      texture.refresh();texture.setFilter(1);
      const ready={key,frames:packed.frames,bytes:pending.bytes};
      angle.pages.set(page,ready);angle.pending.delete(page);
      applyWallPage(scene,ready);
      if(!initial)yield;
  }
}
function wallNearCamera(camera,focus,edge){
 const mid=edge.samples[3].foot;
 return Math.abs(mid.x-focus.x)<=camera.width/(2*camera.zoom)+165&&Math.abs(mid.y-focus.y)<=camera.height/(2*camera.zoom)+180;
}
function paintWallPreview(scene,wall,edge){
  edge.paletteSector=scene.layout.sector??1;
  edge.geology=scene.layout.grid[edge.rockRow]?.[edge.rockCol]?wallGeology(scene.layout,edge.rockRow*scene.layout.grid[0].length+edge.rockCol):null;
  edge.portal=isCavePortalEdge(scene.layout,scene.layout.grid,edge);
  wall.image.setVisible(true);
  const pts=edge.samples.flatMap(s=>[s.foot,s.lower,s.mid,s.ledge,s.cap]),footline=edge.samples.map(s=>s.foot);
  Object.assign(wall,{mask:null,left:Math.min(...pts.map(p=>p.x)),right:Math.max(...pts.map(p=>p.x)),
    top:Math.min(...pts.map(p=>p.y)),bottom:Math.max(...pts.map(p=>p.y)),
    depthY:Math.max(...footline.map(p=>p.y))+2,footline,front:edge.front,polygons:caveWallPolygons(edge.samples,edge.portal)});
  if(!wall.image.clear){
    const alpha=wall.image.alpha;wall.image.destroy();wall.image=scene.add.graphics().setAlpha(alpha).setName('cave-wall');
  }
  paintConnectedWall(wall.image.clear().setDepth(10000+wall.depthY),edge);
}
// Keep wall objects alive while their shared contour vertices move.
export function rotateWalls(scene,settled){
  const camera=scene.cameras.main,focus=scene.cameraAnchor??project(scene.position.x,scene.position.y);
  const map=scene.caveWallMap??scene.layout.grid;
  const loops=caveWallContours(map,64,scene.layout.relief);scene.caveWallLoops=loops;
  scene.wallPages?.return?.();
  scene.wallPages=settled?wallPages(scene,map,loops):null;
  for(const wall of scene.caveForeground){
    const edge=loops[wall.loop][wall.index];
    if(!wallNearCamera(camera,focus,edge)){wall.image.setVisible(false);continue;}
    paintWallPreview(scene,wall,edge);
  }
  scene.caveWallFocus={x:focus.x,y:focus.y,zoom:camera.zoom,width:camera.width,height:camera.height};
}
function streamWallPages(scene,map,focus){
  const loops=caveWallContours(map,64,scene.layout.relief);scene.caveWallLoops=loops;
  scene.caveWallCache={angles:new Map(),cycle:0,textureBytes:0,painted:0,reused:0,partialResumes:0};
  const camera=scene.cameras.main;
  for(const [li,loop] of loops.entries())for(const [ei,edge] of loop.entries()){
    const image=scene.add.graphics().setName('cave-wall').setVisible(false),wall={image,loop:li,index:ei,loopLength:loop.length,depthY:0};
    scene.caveForeground.push(wall);
    if(wallNearCamera(camera,focus,edge))paintWallPreview(scene,wall,edge);
  }
  scene.caveWallFocus={x:focus.x,y:focus.y,zoom:camera.zoom,width:camera.width,height:camera.height};
  scene.wallPages=wallPages(scene,map,loops);scene.lastMapKey='';
}
export function refreshExcavatedWalls(scene){
  const started=performance.now();
  for(const w of scene.caveForeground??[])w.image?.destroy();
  releaseCaveWallCache(scene);
  const map=scene.caveWallMap=caveExcavationMap(scene.layout);
  patchCaveGroundMaterial(scene,map);
  streamWallPages(scene,map,scene.cameraAnchor??scene.layout.relief.project(scene.position.x,scene.position.y));
  for(const v of scene.veins??[])if(v.excavation&&v.view?.visible)v.view.orbitAnchor?.();
  refreshAnnexArt(scene);scene.fogState?.refreshMask?.();
  scene.lastExcavationRenderMs=performance.now()-started;
}
export function ensureCaveWallVisibility(scene){
  if(!scene.wallPages||!scene.caveWallLoops||!scene.cameraAnchor)return;
  const focus=scene.cameraAnchor,last=scene.caveWallFocus,camera=scene.cameras.main;
  if(last&&Math.abs(last.x-focus.x)+Math.abs(last.y-focus.y)<24&&Math.abs(last.zoom-camera.zoom)<.03&&last.width===camera.width&&last.height===camera.height)return;
  scene.caveWallFocus={x:focus.x,y:focus.y,zoom:camera.zoom,width:camera.width,height:camera.height};
  let changed=false;
  for(const wall of scene.caveForeground){
    if(wall.image.visible!==false)continue;
    const edge=scene.caveWallLoops[wall.loop][wall.index];
    if(wallNearCamera(camera,focus,edge)){paintWallPreview(scene,wall,edge);changed=true;}
  }
  if(changed)scene.caveDecorSort=null;
}
function polygonIntersectsRect(poly,left,top,right,bottom){
  if(poly.some(p=>p.x>=left&&p.x<=right&&p.y>=top&&p.y<=bottom))return true;
  const corners=[{x:left,y:top},{x:right,y:top},{x:right,y:bottom},{x:left,y:bottom}];
  if(corners.some(p=>pointInPolygon(p.x,p.y,poly)))return true;
  // Liang-Barsky segment clipping catches even thin slivers crossing the actor
  // between the old sparse point samples.
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length],dx=b.x-a.x,dy=b.y-a.y;
    let lo=0,hi=1,hit=true;
    for(const [p,q] of [[-dx,a.x-left],[dx,right-a.x],[-dy,a.y-top],[dy,bottom-a.y]]){
      if(Math.abs(p)<1e-8){if(q<0){hit=false;break;}}
      else {const t=q/p;if(p<0)lo=Math.max(lo,t);else hi=Math.min(hi,t);if(lo>hi){hit=false;break;}}
    }
    if(hit)return true;
  }
  return false;
}
export function wallDepthAtX(wall,x){
  if(!wall.footline?.length)return wall.depthY;
  let best=Infinity,y=wall.depthY;
  for(let i=1;i<wall.footline.length;i++){
    const a=wall.footline[i-1],b=wall.footline[i],dx=b.x-a.x;
    const t=Math.abs(dx)<1e-8?.5:clamp((x-a.x)/dx,0,1);
    const px=lerp(a.x,b.x,t),distance=Math.abs(x-px);
    if(distance<best){best=distance;y=lerp(a.y,b.y,t);}
  }
  return y;
}
// Measure intersection area of the actual body scanlines and opaque rock.
// During orbit, transient vector faces replace atlas images.
export function caveCoverage(wall,actor){
  const mask=wall.mask;
  let covered=0,total=0;
  for(const [l,t,r,b] of actor.occlusionSpans){
    const left=actor.x+l,right=actor.x+r,top=actor.y+t,bottom=actor.y+b;
    total+=(r-l)*(b-t);
    if(right<=wall.left||left>=wall.right||bottom<=wall.top||top>=wall.bottom)continue;
    if(mask){
      const x0=(left-mask.x)/PIXEL_SIZE,x1=(right-mask.x)/PIXEL_SIZE;
      const y0=(top-mask.y)/PIXEL_SIZE,y1=(bottom-mask.y)/PIXEL_SIZE;
      for(let j=Math.max(0,Math.floor(y0));j<Math.min(mask.height,y1);j++){
        const dy=Math.min(j+1,y1)-Math.max(j,y0);
        for(let i=Math.max(0,Math.floor(x0));i<Math.min(mask.width,x1);i++){
          if(mask.bits[j*mask.width+i])covered+=dy*(Math.min(i+1,x1)-Math.max(i,x0))*PIXEL_SIZE**2;
        }
      }
    }else{
      for(let x=left;x<right-.001;x+=PIXEL_SIZE){
        const w=Math.min(PIXEL_SIZE,right-x);
        if(!wall.polygons||wall.polygons.some(poly=>pointInPolygon(x+w*.5,(top+bottom)*.5,poly)))covered+=w*(b-t);
      }
    }
  }
  return total?clamp(covered/total,0,1):0;
}
function behindWall(wall,actor){
  return wall.front!==false&&actor.y<wallDepthAtX(wall,actor.x)-.15&&
    (!Number.isFinite(actor.depth)||!Number.isFinite(wall.image?.depth)||actor.depth<wall.image.depth);
}
export function caveWallObscures(wall,actor){
  // The wall must actually render in front. Mere proximity or a wall under
  // the character cannot make it transparent.
  if(!behindWall(wall,actor))return false;
  if(wall.mask&&actor.occlusionSpans)return caveCoverage(wall,actor)>0;
  const spans=actor.occlusionSpans?.length?actor.occlusionSpans:[[-9,-34,9,2]];
  if(!wall.polygons){
    return spans.some(([l,t,r,b])=>actor.x+r>wall.left&&actor.x+l<wall.right&&actor.y+b>wall.top&&actor.y+t<wall.bottom);
  }
  return spans.some(([l,t,r,b])=>{
    const left=actor.x+l+.12,right=actor.x+r-.12,top=actor.y+t+.12,bottom=actor.y+b-.12;
    if(right<=wall.left||left>=wall.right||bottom<=wall.top||top>=wall.bottom)return false;
    return wall.polygons.some(poly=>polygonIntersectsRect(poly,left,top,right,bottom));
  });
}
export function updateCaveOcclusion(scene,actors,delta=16){
  const walls=scene.caveForeground??[],bodies=[];
  for(const actor of actors){
    if(!actor||actor.visible===false)continue;
    const spans=actor.occlusionSpans??[[-9,-34,9,2]];
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
    for(const [l,t,r,b] of spans){left=Math.min(left,l);right=Math.max(right,r);top=Math.min(top,t);bottom=Math.max(bottom,b);}
    bodies.push({actor,spans,left:left+actor.x,right:right+actor.x,top:top+actor.y,bottom:bottom+actor.y,relations:[]});
  }
  // Wall vs wall order belongs to the terrain, not to the passing player.
  // Changing a whole face's depth at the actor's current x makes adjoining
  // faces swap draw order and flash at the miter even with unchanged alpha.
  for(const wall of walls){
    if(!wall.image.scene||wall.image.visible===false)continue;
    const depth=10000+wall.depthY;
    if(wall.image.setDepth&&wall.image.depth!==depth)wall.image.setDepth(depth);
    wall.occlusionCoverage=0;
    for(const body of bodies){
      if(body.right<=wall.left||body.left>=wall.right||body.bottom<=wall.top||body.top>=wall.bottom)continue;
      const a=body.actor,fraction=caveCoverage(wall,{x:a.x,y:a.y,occlusionSpans:body.spans});
      if(fraction<=.001)continue;
      const line=wallDepthAtX(wall,a.x),inFront=a.y>=line-.15;
      body.relations.push({wall,depth,inFront,fraction,distance:Math.abs(a.y-line)});
    }
  }
  // Put only the actor on the appropriate side of the stable rock faces.
  // In an ambiguous corner prefer the visible side of a front contact;
  // the genuinely occluding faces still fade according to their coverage.
  for(const {actor,relations} of bodies){
    const base=10000+actor.y+.01;
    let lower=-Infinity,upper=Infinity;
    for(const r of relations){
      if(r.inFront)lower=Math.max(lower,r.depth+.02);
      else upper=Math.min(upper,r.depth-.02);
    }
    const depth=lower<=upper?clamp(base,lower,upper):Math.max(base,lower);
    if(actor.setDepth){if(actor.depth!==depth)actor.setDepth(depth);}
    else actor.depth=depth;
    for(const r of relations){
      if(!r.inFront&&r.wall.front!==false)r.wall.occlusionCoverage=Math.max(r.wall.occlusionCoverage,r.fraction);
    }
  }
  for(const wall of walls){
    if(!wall.image.scene||wall.image.visible===false)continue;
    const coverage=wall.occlusionCoverage??0;
    const exposure=scene.apron?.length&&scene.layout?.passage?smooth((scene.coverBand??0)*2):1;
    const target=exposure*(1-.50*smooth((coverage-.10)/.24)),current=wall.image.alpha;
    if(current>exposure){wall.image.setAlpha(exposure);continue;}
    if(target===current)continue;
    const factor=1-Math.exp(-Math.min(delta,80)/(target<current?62:95));
    if(Math.abs(target-current)>.004)wall.image.setAlpha(current+(target-current)*factor);
    else wall.image.setAlpha(target);
  }
  sortCaveDecor(scene);
}

// Keep fixed flora on its own side of locally sorted walls. Cache genuine
// intersections per angle instead of changing its opacity or moving it.
export function sortCaveDecor(scene){
  const decor=scene.caveDecor??[],walls=scene.caveForeground??[];
  if(!decor.length)return;
  const yaw=scene.viewAngle??cameraSettings.yaw,serial=scene.caveAtlasSerial??0;
  if(scene.caveDecorSort?.yaw!==yaw||scene.caveDecorSort?.serial!==serial||scene.caveDecorSort?.count!==decor.length){
    const entries=[];
    for(const view of decor){
      if(!view.scene||!view.occlusionSpans?.length)continue;
      let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
      for(const [l,t,r,b] of view.occlusionSpans){left=Math.min(left,l+view.x);top=Math.min(top,t+view.y);right=Math.max(right,r+view.x);bottom=Math.max(bottom,b+view.y);}
      const relations=[];
      for(let index=0;index<walls.length;index++){
        const wall=walls[index];
        if(!wall.footline)continue;
        if(right<=wall.left||left>=wall.right||bottom<=wall.top||top>=wall.bottom||caveCoverage(wall,view)<=.001)continue;
        const line=wallDepthAtX(wall,view.x);
        relations.push({index,inFront:view.y>=line-.15,distance:Math.abs(view.y-line)});
      }
      if(relations.length)entries.push({view,relations});
    }
    scene.caveDecorSort={yaw,serial,count:decor.length,entries};
  }
  for(const {view,relations} of scene.caveDecorSort.entries){
    if(!view.scene)continue;
    const base=10000+view.y;
    let lower=-Infinity,upper=Infinity,closest=null;
    for(const r of relations){
      const image=walls[r.index]?.image;
      if(!image?.scene||image.visible===false||!Number.isFinite(image.depth))continue;
      const depth=image.depth+(r.inFront?.02:-.02);
      if(r.inFront)lower=Math.max(lower,depth);else upper=Math.min(upper,depth);
      if(!closest||r.distance<closest.distance)closest={...r,depth};
    }
    const next=lower<=upper?clamp(base,lower,upper):(closest?.inFront?Math.max(base,closest.depth):Math.min(base,closest?.depth??base));
    if(view.depth!==next)view.setDepth(next);
  }
}
