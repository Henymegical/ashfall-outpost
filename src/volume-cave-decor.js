import {createCaveDecorVisibility} from './volume-cave-decor-visibility.js';
import {volumeConnectedMaskBlend,WALK_MASK_START} from './volume-section-view.js';
import {VOLUME_CAVE_BIOMES,caveBiomeAt} from '../shared/simulation/volume-biome.js';
import {rasterCaveBillboard,volumeCaveBillboardProjection,volumeCaveBillboardEyeFade} from './volume-depth-billboards.js';
import {lineClearVolume} from '../shared/simulation/volume-combat.js';
import {PixelBrush} from './pixel-brush.js';
import {planetTangentBasis} from '../shared/simulation/planet-camera.js';
import {volumeHabitats,volumeDepth,volumeGeology,sampleVolumeDensity,vnorm,vlength,vsub,vscale,vadd,vdot} from '../shared/simulation/planet-volume.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
import {caveSectionCoordinates} from '../shared/simulation/volume-cave-walk-slice.js';
import {volumeDistanceFade} from './volume-nature-stream.js';
import {volumeDistanceMemo} from '../shared/simulation/volume-spatial-memo.js';

const hash=(text,seed)=>{let h=seed>>>0;for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619);return (h>>>0)/4294967295;};
function floor(world,p){if(sampleVolumeDensity(world,p)>-5)return null;const up=vnorm(p),hit=raycastVolume(world,p,vscale(up,-1),160);return hit&&vdot(hit.normal,up)>.46?hit:null;}
// Site geometry is deterministic for the same world and edit revision.
// Movement only changes which sites are in range and their distance order;
// it must not repeat every support ray/material query on the render thread.
export function createVolumeCaveDecorCandidateCache(maxSites=384){
 let world=null,signature='',sites=new Map(),hits=0,misses=0;
 return {
  begin(next,revision){let geometry=0;for(const value of next.revisions.values())geometry+=value;const key=[revision,next.editSequence??0,next.edits.size,next.filled?.size??0,geometry].join(':');if(next!==world||signature!==key){sites.clear();world=next;signature=key;}hits=misses=0;},
  get(id,make){if(sites.has(id)){const value=sites.get(id);sites.delete(id);sites.set(id,value);hits++;return value;}misses++;const value=make();sites.set(id,value);while(sites.size>maxSites)sites.delete(sites.keys().next().value);return value;},
  get metrics(){return {sites:sites.size,hits,misses};}
 };
}
export function volumeCaveDecorCandidates(world,position,cache=null,revision=world.editSequence??0){
 const out=[],depth=volumeDepth(world,position),preload=depth<45?900:580;
 cache?.begin(world,revision);
 const add=(id,center,extent,kindHint)=>{
  if(vlength(vsub(center,position))>preload)return;
  const make=()=>{
   const result=[],frame=planetTangentBasis(center),r=hash(id,world.seed),count=2+Math.floor(r*2);
   for(let i=0;i<count;i++){
    const key=id+':'+i,a=(i/count+r)*Math.PI*2,l=extent*(.55+hash(key,world.seed^0x98b)*.25);
    const p=vadd(center,vadd(vscale(frame.right,Math.cos(a)*l),vscale(frame.forward,Math.sin(a)*l))),support=floor(world,p),point=support?.point;
    if(!point)continue;const supportDepth=volumeDepth(world,point);if(supportDepth<25)continue;
    // The shallow throat is a recognizable route, not a row of large props
    // across the approach. Plants and scree keep their genuine side support.
    const entry=world.entrances.find(e=>e.entry&&vlength(vsub(e.surface,point))<240);
    if(entry){const q=vsub(point,entry.surface),along=vdot(q,entry.entry.forward)/entry.entry.lengthScale,across=vdot(q,entry.entry.side)/entry.entry.lengthScale;if(along>-100&&along<145&&Math.abs(across)<29)continue;}
    const mineral=volumeGeology(world,vadd(point,vscale(vnorm(point),-3)));
    const biome=caveBiomeAt(world,point),profile=VOLUME_CAVE_BIOMES[biome],roll=hash(key,world.seed^0x11);
    const type=kindHint??(roll>.22?profile.flora:mineral==='stone'||mineral==='ore'?'shale':'mineral');
    result.push({id:key,point,normal:support.normal,type,mineral,biome,seed:r+i*.79,supportDepth});
   }
   return result;
  };
  for(const candidate of cache?cache.get(id,make):make()){const distance=vlength(vsub(candidate.point,position));if(distance<=preload-15)out.push({candidate,distance});}
 };
 for(const mouth of world.entrances){
  if(depth<45&&vlength(vsub(mouth.surface,position))>preload+160)continue;
  for(let i=1;i<mouth.tunnel.length;i++){
   const a=mouth.tunnel[i-1],b=mouth.tunnel[i],mid=vadd(a,vscale(vsub(b,a),.5));add(mouth.id+':arch:'+i,mid,36,i%2?undefined:'shale');
  }
  add(mouth.id+':chamber',mouth.chamber,75);
  for(let i=0;i<mouth.lobes.length;i++)add(mouth.id+':lobe:'+i,mouth.lobes[i].center,46);
  for(const branch of mouth.branches??[])for(let i=1;i<branch.path.length;i++){const a=branch.path[i-1],b=branch.path[i],mid=vadd(a,vscale(vsub(b,a),.5));add(mouth.id+':branch:'+branch.id+':wall:'+i,mid,42,i%2?undefined:'shale');}

 }
 if(depth>=20)for(const h of volumeHabitats(world,position,530))add(h.id,h.center,h.radius*.73);
 return out.sort((a,b)=>a.distance-b.distance).slice(0,80).map(({candidate})=>({...candidate,point:[...candidate.point],normal:[...candidate.normal]}));
}
export function paintVolumeCaveDecor(view,p){
 const g=new PixelBrush(view),r=p.seed;
 if(p.type==='fungi'){
  for(let i=0;i<3;i++){const x=(i-1)*7,y=i===1?-2:1,h=7+Math.floor((r*17+i*3)%7)+(i===1?4:0),w=8+(i===1?3:0);
   g.fillStyle(0x151820,.40).fillEllipse(x,y+1,w+5,4);
   g.fillStyle(0x332c38).fillRect(x-2,y-h,4,h+1);g.fillStyle(0xa6a59a,.82).fillRect(x-1,y-h,2,h);
   const profile=VOLUME_CAVE_BIOMES[p.biome],cap=profile?.cap??0x9d6d86;g.fillStyle(0x2d303f).fillEllipse(x,y-h,w+3,7);g.fillStyle(cap).fillEllipse(x,y-h-2,w,6);g.fillStyle(profile?.highlight??0xbe94ad,.85).fillRect(x-2,y-h-4,3,2);
  }
 }else if(p.type==='fan'){
  // Sessile mineral-feeding organisms: wide scalloped fans with ribbed
  // silhouettes and small anchoring feet, distinct from umbrella fungi.
  for(let i=0;i<3;i++){const x=(i-1)*9,y=i===1?-3:2,h=9+Math.floor((r*17+i*4)%7);
   g.fillStyle(0x171d24,.45).fillEllipse(x,y+2,15,5);
   g.fillStyle(0x2b4947).fillRect(x-2,y-h+5,4,h-3);
   const shape=[{x:x-8,y:y-h+4},{x:x-7,y:y-h},{x:x-3,y:y-h-3},{x:x+2,y:y-h-4},{x:x+7,y:y-h-1},{x:x+8,y:y-h+3},{x,y:y-3}];
   g.fillStyle(0x304c4a).fillPoints(shape);g.fillStyle(0x638d82).fillPoints(shape.slice(1,-1).concat({x,y:y-4}));
   for(const a of [-5,0,5])g.lineStyle(1.6,0xa5baa2,.78).lineBetween(x,y-5,x+a,y-h-1);
   g.fillStyle(0xb9c7aa,.7).fillRect(x-2,y-h-3,3,2);
  }
 }else if(p.type==='mat'){
  // Low sulfur-loving colonies, amber crust and pore-like openings; no
  // dangerous-looking large glow or decorative fake resource node.
  g.fillStyle(0x1d1b20,.5).fillEllipse(0,2,34,11);
  for(let i=0;i<6;i++){const a=r*8+i*2.399963,x=Math.cos(a)*(5+i*1.6),y=Math.sin(a)*(3+i*.55),w=7+(i%3)*3;
   g.fillStyle(0x473b2c).fillEllipse(x,y,w+4,w*.63+3);
   g.fillStyle(i%2?0xa58048:0x85683f).fillEllipse(x,y-2,w,w*.6);
   g.fillStyle(0x392c2c).fillRect(x-1,y-2,3,2);
   g.fillStyle(0xd0b077,.85).fillRect(x-2,y-4,3,2);
  }
 }else if(p.type==='prism'){
  // Tall deep quartz growths: faceted, narrow silhouettes and muted
  // violet/cold highlights, with a rock base rather than a floating icon.
  g.fillStyle(0x191927,.48).fillEllipse(0,3,34,8);
  for(let i=0;i<4;i++){const x=(i-1.5)*7,y=i%2*4-1,h=12+Math.floor((r*23+i*7)%13),lean=(i-1.5)*2;
   const a={x:x-3,y},b={x:x+lean-3,y:y-h+5},c={x:x+lean,y:y-h},d={x:x+lean+4,y:y-h+5},e={x:x+4,y:y+1},f={x:x+1,y:y-2};
   g.fillStyle(0x3e3857).fillPoints([a,b,c,d,e]);g.fillStyle(0x8881a9).fillPoints([b,c,f,a]);g.fillStyle(0x645d88).fillPoints([c,d,e,f]);g.lineStyle(1.6,0xd1c7d9,.74).lineBetween(b.x,b.y,c.x,c.y);
  }
 }else{
  const palette=p.mineral==='sulfur'?[0x544731,0xb19a56,0xe0c582]:p.mineral==='hematite'?[0x4c3a42,0x93625d,0xc58b76]:p.mineral==='cuprite'?[0x493a39,0xb08359,0xe9b986]:p.mineral==='cassiterite'?[0x414951,0x909eaa,0xc8d7ce]:[0x393844,0x676875,0xa0a5b4];
  for(let i=0;i<4;i++){const x=(i-1.5)*6,y=i%2*4-2,h=5+Math.floor((r*19+i*7)%11);
   g.fillStyle(0x181821,.4).fillEllipse(x,y+2,12,5);const points=[{x:x-5,y},{x:x-3,y:y-h*.62},{x:x+2,y:y-h},{x:x+6,y:y-3},{x:x+5,y:y+1}];
   g.fillStyle(palette[0]).fillPoints(points,true);g.fillStyle(palette[1]).fillPoints([points[1],points[2],points[3],{x:x+1,y:y-1}],true);g.lineStyle(1.6,palette[2],.70).lineBetween(points[1].x,points[1].y,points[2].x,points[2].y);
  }
 }
}
// Only the artificial connected-section cap may gate a whole rooted
// decoration. Physical rock still occludes individual pixels in the shared
// depth buffer; the gate prevents a support point hidden by a black cut
// pocket from leaving its bright fan/scree floating in that void.
export function caveDecorApertureFactor(cut,connected,rootRayVisible){
 return connected&&rootRayVisible?1:1-volumeConnectedMaskBlend(cut);
}
export function attachVolumeCaveDecor(scene,state){
 const pool=new Map(),physicalVisibility=createCaveDecorVisibility(state.world),candidateCache=createVolumeCaveDecorCandidateCache();let anchor=null,revision=-1,lastBand=null,lastDraw=performance.now();
 state.drawCaveDecor=()=>{
  const player=state.actor.position,depth=volumeDepth(state.world,player),now=performance.now(),dt=Math.max(0,Math.min(90,now-lastDraw));lastDraw=now;
  const rev=state.worldEditRevision??state.world.edits.size,band=depth<20?0:depth<45?1:2;
  if(!anchor||vlength(vsub(player,anchor))>95||rev!==revision||band!==lastBand){
   anchor=[...player];revision=rev;lastBand=band;const next=new Map();
   for(const p of volumeCaveDecorCandidates(state.world,player,candidateCache,rev)){const old=pool.get(p.id),artKey=[p.id,p.type,p.biome,p.mineral].join(':');if(!old){next.set(p.id,{...p,artKey,supportRevision:rev,raster:rasterCaveBillboard(p,paintVolumeCaveDecor),opacity:0});}else{const artChanged=old.artKey!==artKey,rootMoved=vlength(vsub(old.point,p.point))>8;Object.assign(old,p,{artKey,retiring:false,supportRevision:rev});if(rootMoved){old.opacity=0;old.physicalSight=null;old.lightAt=-Infinity;}if(artChanged)old.raster=rasterCaveBillboard(p,paintVolumeCaveDecor);pool.delete(p.id);next.set(p.id,old);}}
   for(const [id,p] of pool){if(rev!==p.supportRevision&&sampleVolumeDensity(state.world,vadd(p.point,vscale(p.normal??vnorm(p.point),-2)))<=0)continue;p.retiring=true;p.supportRevision=rev;next.set(id,p);}pool.clear();for(const [id,p] of next)pool.set(id,p);
  }
  physicalVisibility.begin(state.camera,rev,now);const lights=[],billboards=[],fadeIn=1-Math.exp(-dt/180),fadeOut=1-Math.exp(-dt/190);let visibleCount=0,entranceVisible=0,maximumAlpha=0,rejectedBySection=0,rejectedByRock=0;const types={};
  for(const [id,p] of pool){
   const q=volumeCaveBillboardProjection(state.camera,p.point),d=volumeDistanceMemo(p.point,player),eyeFade=volumeCaveBillboardEyeFade(state.camera,p.point),shallow=state.camera.cutaway<.70;
   const margin=state.camera.physicalDolly?Math.max(65,32*(q?.scale??1)):65,nearScreen=q&&q.x>=-margin&&q.x<=state.camera.width+margin&&q.y>=-margin&&q.y<=state.camera.height+margin;
   const suitable=nearScreen&&!p.retiring&&d<850&&Math.abs(p.supportDepth-depth)<(shallow?155:110);
   // Reject only unrelated stacked chambers, not pieces behind walls.
   // Terrain fragments in the same pass determine the actual silhouette.
   const aperture=state.renderer.aperture,xy=!state.camera.interior&&aperture?.roof&&state.camera.cutaway>WALK_MASK_START?caveSectionCoordinates(aperture,p.point):null;
   let connected=true;
   if(xy){const ix=Math.round(xy[0]),iy=Math.round(xy[1]),radius=vlength(p.point);connected=false;
    for(let dy=-1;dy<=1&&!connected;dy++)for(let dx=-1;dx<=1;dx++){const x=ix+dx,y=iy+dy,i=y*aperture.side+x;if(x>=0&&y>=0&&x<aperture.side&&y<aperture.side&&aperture.mask[i]&&Math.abs(aperture.floor[i]-radius)<32){connected=true;break;}}
   }
   const rootRayVisible=!nearScreen||state.camera.cutaway<=WALK_MASK_START||state.renderer.isSectionVisible(p.point,state.camera,true);
   p.sectionAperture=aperture;p.sectionCamera=state.camera;p.sectionRootVisible=rootRayVisible;
   const sectionFactor=caveDecorApertureFactor(state.camera.cutaway,connected,rootRayVisible);
   const target=suitable?volumeDistanceFade(d,shallow?500:330,shallow?800:520)*sectionFactor:0;
   if(suitable&&sectionFactor<.001)rejectedBySection++;
   p.opacity+=(target-p.opacity)*(target>p.opacity?fadeIn:fadeOut);
   if(p.retiring&&p.opacity<.012){pool.delete(id);continue;}
   if(!q||p.opacity<.012||sectionFactor<.001)continue;
   const sectionExposed=Boolean(xy&&connected&&rootRayVisible&&state.renderer.sectionReady&&state.camera.cutaway>=.56);
   if(!physicalVisibility.visible(p,sectionExposed)){rejectedByRock++;continue;}
   if(p.opacity*eyeFade>.012){billboards.push(p);visibleCount++;types[p.type]=(types[p.type]??0)+1;maximumAlpha=Math.max(maximumAlpha,p.opacity*eyeFade);if(id.includes(':arch:'))entranceVisible++;}
   if((p.type==='fungi'||p.type==='fan')&&d<180){
    const head=vadd(p.point,vscale(vnorm(p.point),10));
    if(now-(p.lightAt??-Infinity)>180){p.lightAt=now;p.lightVisible=state.renderer.isSectionVisible(p.point,state.camera,true)&&lineClearVolume(state.world,vadd(player,vscale(state.actor.frame.up,16)),head);}
    if(p.lightVisible)lights.push({position:head,strength:(p.type==='fungi'?.20:.13)*p.opacity,color:VOLUME_CAVE_BIOMES[p.biome]?.light??[.07,.15,.13],radius:45,d});
   }
  }
  state.caveBillboards=billboards;
  state.caveDecorMetrics={prepared:pool.size,visible:visibleCount,entranceVisible,maximumAlpha,rejectedBySection,rejectedByRock,physicalVisibility:physicalVisibility.metrics,candidateCache:candidateCache.metrics,types};
  return lights.sort((a,b)=>a.d-b.d).slice(0,5);
 };
 scene.events.once('shutdown',()=>{pool.clear();state.caveBillboards=[];});
}
