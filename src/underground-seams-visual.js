import {passageHalfWidth} from '../shared/simulation/world-walk.js';
import {prepareCaveRegion} from './cave-region-prewarm.js';
import {surveyPassage} from '../shared/simulation/passage.js';
import {shaftSite,shaftDiscovered} from '../shared/simulation/cave-sector.js';
import {groundMesh} from './ground-mesh.js';
import {materialRegion} from './texture-region.js';
import {applyCaveStoneMaterial,bakeCaveStoneChips,bakeCaveVentFissures} from './cave-floor-material.js';
import {activeTerrain} from '../shared/simulation/terrain.js';
import {undergroundFrame,undergroundSeams,regionScreenPoint} from '../shared/simulation/underground-topology.js';
import {surveyCave} from '../shared/simulation/cave-layout.js';
import {excavationOpen} from '../shared/simulation/cave-excavation.js';
import {caveExcavationMap} from './cave-excavation-visual.js';
import {hasCaveRenderMaterial,pumpCaveRenderPreparation,caveDistanceField,caveMaterialSampler,caveWallContours,paintSeamWallBrush} from './cave-visual.js';
import {terrainMaterialColor} from './terrain-visual.js';
import {basis,project,cameraSettings,withYaw,BASE_YAW} from './projection.js';
import {pixelImage,PIXEL_SIZE} from './pixel-brush.js';
import {placeActor} from './primitives.js';

const VISIBLE_RANGE=340,STEP=12;
const descending=link=>link.to.zone==='passage'&&link.direction<0;
const rangeOf=link=>descending(link)?185:link.to.zone==='surface'?370:410;
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const hash=(x,y)=>(Math.imul(Math.floor(x)+919,0x45d9f3b)^Math.imul(Math.floor(y)-571,0x119de1f3))>>>0;
function descent(n){
 const {a,b,pointA,pointB}=undergroundSeams(activeTerrain,n).upper;
 return {from:a,to:b,source:pointA,target:pointB,direction:-1,key:'descent'};
}
function links(scene,surface){
 if(surface)return [descent(1)];
 const layout=scene.layout,n=layout.sector,seams=undergroundSeams(activeTerrain,n);
 const frame=undergroundFrame(activeTerrain,layout.passage?'passage':'cave',n);
 if(layout.passage)return [
  {from:frame,to:seams.upper.a,source:seams.upper.pointB,target:seams.upper.pointA,direction:1,key:'upper'},
  {from:frame,to:seams.lower.b,source:seams.lower.pointA,target:seams.lower.pointB,direction:-1,key:'lower'},
 ];
 const result=[{from:frame,to:seams.lower.a,source:seams.lower.pointB,target:seams.lower.pointA,direction:1,key:'exit'}];
 if(shaftDiscovered(layout,shaftSite(layout)))result.push(descent(n+1));
 return result;
}
function dataFor(scene,link,entry){
 if(link.to.zone==='surface')return entry.data?.key==='surface'?entry.data:{layout:null,map:null,key:'surface'};
 if(link.to.zone==='passage')return entry.data?.key==='passage'?entry.data:{layout:link.to.layout,map:link.to.layout.grid,key:'passage'};
 const depth=link.to.depth,progress=scene.base?.expedition?.levels?.[depth]??scene.expedition?.levels?.[depth],known=scene.snapshot?.caveNeighbors?.[depth],ids=known?.excavated??(progress?[...progress.depleted]:[]),key=depth+':'+ids.join(',');
 if(entry.data?.key===key)return entry.data;
 const layout=surveyCave(depth,activeTerrain.seed);excavationOpen(layout,ids);return {layout,map:caveExcavationMap(layout),key};
}
function fromLocal(link,p){
 return {x:p.x+link.to.offset.x-link.from.offset.x,y:p.y+link.to.offset.y-link.from.offset.y};
}
function onOtherSide(scene,link,point,slack=0){
 // Draw only actual neighbouring ground beyond the seam, not an overlapping
 // independent terrain rectangle or the part hidden beneath the local floor.
 const along=link.direction*(point.y-link.target.y),d=dist(point,link.target),range=rangeOf(link);
 if(along< -slack||d>range)return false;
 const lateral=Math.abs(point.x-link.target.x);
 if(descending(link))return lateral<=passageHalfWidth(along)+6;
 if(link.key==='upper')return along>=-slack;
 const local=fromLocal(link,point);
 return !scene.layout.open(local.x,local.y,1)||link.direction*(point.y-link.target.y)<24;
}
function floorPatch(scene,entry,link,data){
 const start=performance.now(),p=link.target,range=rangeOf(link),relief=data.layout?.relief??{height:link.to.height,width:activeTerrain.width,heightUnits:activeTerrain.height};
 const x=Math.max(0,Math.floor((p.x-range)/32)*32),y=Math.max(0,Math.floor((p.y-range)/32)*32),right=Math.min(relief.width,Math.ceil((p.x+range)/32)*32),bottom=Math.min(relief.heightUnits,Math.ceil((p.y+range)/32)*32);
 const width=right-x,height=bottom-y,step=PIXEL_SIZE,sampleStep=3.2,old=entry.floorTexture,key='ash-region-floor-'+scene.sys.settings.key+'-'+activeTerrain.seed+'-'+link.from.depth+'-'+link.key+'-'+(++entry.serial);
 withYaw(BASE_YAW,()=>{
  const corners=[project(x,y),project(right,y),project(x,bottom),project(right,bottom)],left=Math.floor(Math.min(...corners.map(p=>p.x))/step)*step-4,top=Math.floor(Math.min(...corners.map(p=>p.y))/step)*step-4,endX=Math.ceil(Math.max(...corners.map(p=>p.x))/step)*step+4,endY=Math.ceil(Math.max(...corners.map(p=>p.y))/step)*step+4;
  const w=Math.ceil((endX-left)/step),h=Math.ceil((endY-top)/step),bw=Math.ceil((endX-left)/sampleStep),bh=Math.ceil((endY-top)/sampleStep),params={x0:left,y0:top,sampleStep,...basis()},base=new Uint8ClampedArray(bw*bh*4),sampler=data.layout?caveMaterialSampler(data.layout,data.map,64,params,data.distance??=caveDistanceField(data.map,64)):null;
  const {c,s,tilt}=params,world=(i,j,px)=>{const a=left+(i+.5)*px,b=(top+(j+.5)*px)/tilt;return {x:a*c+b*s,y:-a*s+b*c};};
  for(let j=0;j<bh;j++)for(let i=0;i<bw;i++){const k=(j*bw+i)*4;if(sampler)sampler(i,j,base,k);else{const q=world(i,j,sampleStep),tone=terrainMaterialColor(q.x,q.y),variation=(hash(q.x,q.y)%7)-3;base[k]=(tone>>16)+variation;base[k+1]=((tone>>8)&255)+variation;base[k+2]=(tone&255)+variation;base[k+3]=255;}}
  const pixels=materialRegion(base,bw,bh,0,0,w,h,sampleStep/step),material={layout:data.layout?{...data.layout,grid:data.map}:null,seed:activeTerrain.seed??0,x0:left,y0:top,step,basePixels:base,baseWidth:bw,baseHeight:bh,sampleStep,c,s,tilt};
  if(data.layout){applyCaveStoneMaterial(pixels,w,h,material);bakeCaveStoneChips(pixels,w,h,material);bakeCaveVentFissures(pixels,w,h,material);}
  const floor=(q)=>!data.layout||Boolean(data.map[Math.floor(q.y/64)]?.[Math.floor(q.x/64)]&&data.map[Math.floor(q.y/64)][Math.floor(q.x/64)]!=='#');
  let cells=0;
  // Fine alpha comes from real floor and the actual aperture, not from
  // translucent quads. It remains world-locked during every camera orbit.
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
   const q=world(i,j,step),k=(j*w+i)*4;
   if(!floor(q)||!onOtherSide(scene,link,q,8)){pixels[k+3]=0;continue;}
   const d=dist(q,p),fade=clamp((range-d)/(descending(link)?90:130),0,1);
   if(descending(link)){
    const run=p.y-q.y,edge=passageHalfWidth(run)+6-Math.abs(q.x-p.x);
    const shade=(.78-.48*clamp(run/140,0,1))*(.48+.52*clamp(edge/12,0,1));
    for(let c=0;c<3;c++)pixels[k+c]*=shade;
   }
   pixels[k+3]=Math.round(255*fade);if(fade>.1)cells++;
  }
  const tex=scene.textures.createCanvas(key,w,h),ctx=tex.context,im=ctx.createImageData(w,h);im.data.set(pixels);ctx.putImageData(im,0,0);tex.refresh();tex.setFilter(1);
  entry.floorImage?.destroy();const img=scene.add.image(left,top,key).setOrigin(0).setScale(step).setDepth(link.from.zone==='surface'?-2.8:-11.7).setName('adjoining-real-region');
  const worldOffset={x:link.to.offset.x-link.from.offset.x,y:link.to.offset.y-link.from.offset.y,z:link.to.offset.z-link.from.offset.z};
  entry.floorImage=groundMesh(img,width,height,relief,{x,y},{padding:0,worldOffset,seams:[p]});entry.cells=cells;
 });
 entry.floorTexture=key;if(old&&scene.textures.exists(old))scene.textures.remove(old);entry.floorBakeMs=performance.now()-start;
}
function prepareWalls(scene,entry,link,data){
 if(!data.layout){entry.wallCount=0;return;}
 const start=performance.now(),p=link.target,anchor=regionScreenPoint(link.from,link.to,p),zero=regionScreenPoint(link.from,link.to,{x:0,y:0}),origin=data.layout.relief.project(0,0),translation={x:zero.x-origin.x-anchor.x,y:zero.y-origin.y-anchor.y};
 const loops=caveWallContours(data.map,64,data.layout.relief),walls=[];
 for(const loop of loops)for(const edge of loop){
  const center={x:(edge.a[0]+edge.b[0])*32,y:(edge.a[1]+edge.b[1])*32};
  if(!onOtherSide(scene,link,center,18))continue;
  const edgeFade=link.key==='upper'?clamp((center.y-p.y+18)/72,0,1):1;
  const alpha=edgeFade*clamp((rangeOf(link)-dist(center,p))/85,0,1);
  if(alpha<.04)continue;walls.push({edge,alpha,translation,depth:regionScreenPoint(link.from,link.to,center).y});
 }
 walls.sort((a,b)=>a.depth-b.depth);
 const points=walls.flatMap(w=>w.edge.samples.flatMap(s=>[s.foot,s.lower,s.mid,s.ledge,s.cap].map(q=>({x:q.x+translation.x,y:q.y+translation.y}))));
 const extent=points.length?{left:Math.min(...points.map(q=>q.x))-4,top:Math.min(...points.map(q=>q.y))-4,right:Math.max(...points.map(q=>q.x))+4,bottom:Math.max(...points.map(q=>q.y))+4}:{left:-3,top:-3,right:3,bottom:3};
 const old=entry.wallTexture,key='ash-region-walls-'+scene.sys.settings.key+'-'+activeTerrain.seed+'-'+link.from.depth+'-'+link.key+'-'+(++entry.serial);
 entry.wallImage=pixelImage(scene,key,anchor.x,anchor.y,extent.left,extent.top,extent.right,extent.bottom,g=>{for(const w of walls)paintSeamWallBrush(g,data.layout,w.edge,w.translation,w.alpha*.94);},entry.wallImage??null).setDepth(link.from.zone==='surface'?-2.7:-11.1).setName('adjoining-rock-walls').setVisible(true);
 entry.wallTexture=key;if(old&&scene.textures.exists(old))scene.textures.remove(old);
 entry.wallCount=walls.length;entry.lastBakeMs=performance.now()-start;
}
function peerViews(scene,entry,link,data,active){
 const seen=new Set(),target=link.to;
 if(active)for(const [id,p] of Object.entries(scene.snapshot?.players??{})){
  if(id===scene.session?.playerId||!p.connected||p.zone!==target.zone||p.zone==='cave'&&p.caveSector!==target.depth||p.zone==='passage'&&p.passageDepth!==target.depth||!onOtherSide(scene,link,p,10))continue;
  if(data.layout&&data.map[Math.floor(p.y/64)]?.[Math.floor(p.x/64)]==='#')continue;
  seen.add(id);let view=entry.peers.get(id);if(!view){view=scene.add.graphics().setName('adjoining-cave-peer');entry.peers.set(id,view);}
  const foot=regionScreenPoint(link.from,target,p);placeActor(view,foot,{x:p.facingX,y:p.facingY},false,{equipment:p.equipped?'carbine':null,gear:{suit:p.suitLevel,cutter:p.cutterLevel},moving:p.moving,terrainPose:true,occlusion:true,time:scene.time.now});view.setVisible(true);
 }
 for(const [id,v] of entry.peers)if(!seen.has(id))v.setVisible(false);
}
function requestPrewarm(scene,layout){
 if(!layout)return;
 const map=layout.passage?layout.grid:caveExcavationMap(layout);if(hasCaveRenderMaterial(scene,layout,map)||pumpCaveRenderPreparation(scene,layout,map))return;
 const key=[layout.seed,layout.sector,layout.passage,layout.dug?.size,cameraSettings.yaw].join(':'),last=scene.regionPrewarmRequest,now=performance.now();
 if(last?.key===key&&now-last.time<1500)return;
 if(prepareCaveRegion(layout))scene.regionPrewarmRequest={key,time:now};
}
export function prepareSurfacePassage(scene){
 if(scene.inBag||!scene.position||activeTerrain.seed===null)return;
 const p=scene.motion?.position??scene.position,m=activeTerrain.mouth;
 if(Math.hypot(p.x-m.x-m.w/2,p.y-m.y-m.h/2)<400){
   requestPrewarm(scene,undergroundFrame(activeTerrain,'passage',1).layout);
   updateUndergroundSeams(scene,true);
 }else disposeUndergroundSeams(scene);
}
function prepareNextRegion(scene,state,position){
 const l=scene.layout,n=l.sector;
 if(l.passage){
  // The actual travel direction chooses the adjoining region. On a pause
  // or after a short U-turn don't thrash the one worker with both targets.
  const dy=state.lastY===undefined?0:position.y-state.lastY;state.lastY=position.y;
  if(state.preferred===undefined){const side=scene.side??scene.snapshot?.players?.[scene.session?.playerId]?.passageSide;state.preferred=side==='lower'?'upper':'lower';}
  if(Math.abs(dy)>.6)state.preferred=dy>0?'upper':'lower';
  const link=state.links.find(l=>l.key===state.preferred);
  if(link?.to.zone==='cave'){
   const entry=state.entries.get(link.key)??(state.prewarmData??={});
   const data=dataFor(scene,link,entry);entry.data=data;requestPrewarm(scene,data.layout);
  }
  return;
 }
 const site=shaftSite(l),up=dist(position,l.exit),down=shaftDiscovered(l,site)?dist(position,site):Infinity;
 if(Math.min(up,down)<340)requestPrewarm(scene,undergroundFrame(activeTerrain,'passage',down<up?n+1:n).layout);
}
export function disposeUndergroundSeams(scene){
 const state=scene.undergroundSeamsVisual;if(!state)return;for(const e of state.entries.values()){for(const v of [e.floorImage,e.wallImage])if(v?.scene)v.destroy();for(const k of [e.floorTexture,e.wallTexture])if(k&&scene.textures.exists(k))scene.textures.remove(k);for(const v of e.peers.values())v.destroy();}
 scene.undergroundSeamsVisual=null;
}
export function updateUndergroundSeams(scene,surface=false){
 const layout=surface?activeTerrain:scene.layout;
 if(!layout||!scene.position)return;
 let state=scene.undergroundSeamsVisual;
 const revision=layout.dug?.size;
 if(!state||state.layout!==layout||state.revision!==revision){
   disposeUndergroundSeams(scene);
   state={layout,revision,entries:new Map(),links:links(scene,surface)};
   scene.undergroundSeamsVisual=state;
 }
 const position=scene.motion?.position??scene.position;
 if(!surface)prepareNextRegion(scene,state,position);
 for(const link of state.links){
  const backing=(scene.apron?.length&&link.key==='upper')||(scene.lowerApron?.length&&link.key==='lower');
  let entry=state.entries.get(link.key);const active=dist(position,link.source)<VISIBLE_RANGE;
  if(!active&&!entry)continue;
  if(!entry){entry={floorImage:null,wallImage:null,floorTexture:null,wallTexture:null,serial:0,peers:new Map(),key:'',floorKey:'',cells:0,wallCount:0};state.entries.set(link.key,entry);}
  entry.floorImage?.setVisible(active);entry.wallImage?.setVisible(active);
  if(!active){peerViews(scene,entry,link,entry.data,false);continue;}
  const data=dataFor(scene,link,entry),floorKey=[revision,data.key].join(':'),key=[cameraSettings.yaw,floorKey].join(':');
  if(entry.floorKey!==floorKey){entry.floorKey=floorKey;entry.data=data;if(!backing)floorPatch(scene,entry,link,data);}
  if(entry.key!==key){entry.key=key;entry.data=data;prepareWalls(scene,entry,link,data);}
  peerViews(scene,entry,link,data,true);
 }
}
