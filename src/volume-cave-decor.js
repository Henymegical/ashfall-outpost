import {VOLUME_CAVE_BIOMES,caveBiomeAt} from '../shared/simulation/volume-biome.js';
import {volumeRenderDepth} from './volume-occlusion.js';
import {lineClearVolume} from '../shared/simulation/volume-combat.js';
import {PixelBrush} from './pixel-brush.js';
import {projectPlanetPoint,planetTangentBasis,planetScreenRay} from '../shared/simulation/planet-camera.js';
import {volumeHabitats,volumeDepth,volumeGeology,sampleVolumeDensity,vnorm,vlength,vsub,vscale,vadd} from '../shared/simulation/planet-volume.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
import {volumeDistanceFade} from './volume-nature-stream.js';

const hash=(text,seed)=>{let h=seed>>>0;for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619);return (h>>>0)/4294967295;};
function floor(world,p){if(sampleVolumeDensity(world,p)>-5)return null;return raycastVolume(world,p,vscale(vnorm(p),-1),160)?.point??null;}
export function volumeCaveDecorCandidates(world,position){
 const out=[],depth=volumeDepth(world,position),preload=depth<45?900:580;
 const add=(id,center,extent,kindHint)=>{
  if(vlength(vsub(center,position))>preload)return;
  const frame=planetTangentBasis(center),r=hash(id,world.seed),count=2+Math.floor(r*2);
  for(let i=0;i<count;i++){
   const key=id+':'+i,a=(i/count+r)*Math.PI*2,l=extent*(.55+hash(key,world.seed^0x98b)*.25);
   const p=vadd(center,vadd(vscale(frame.right,Math.cos(a)*l),vscale(frame.forward,Math.sin(a)*l))),point=floor(world,p);
   if(!point||volumeDepth(world,point)<25||vlength(vsub(point,position))>preload-15)continue;
   const mineral=volumeGeology(world,vadd(point,vscale(vnorm(point),-3)));
   const biome=caveBiomeAt(world,point),profile=VOLUME_CAVE_BIOMES[biome],roll=hash(key,world.seed^0x11);
   const type=kindHint??(roll>.27?profile.flora:mineral==='stone'||mineral==='ore'?'shale':'mineral');
   out.push({id:key,point,type,mineral,biome,seed:r+i*.79});
  }
 };
 for(const mouth of world.entrances){
  if(depth<45&&vlength(vsub(mouth.surface,position))>preload+160)continue;
  for(let i=1;i<mouth.tunnel.length;i++){
   const a=mouth.tunnel[i-1],b=mouth.tunnel[i],mid=vadd(a,vscale(vsub(b,a),.5));add(mouth.id+':arch:'+i,mid,36,i%2?'fungi':'shale');
  }
  add(mouth.id+':chamber',mouth.chamber,75);
  for(let i=0;i<mouth.lobes.length;i++)add(mouth.id+':lobe:'+i,mouth.lobes[i].center,46);
 }
 if(depth>=20)for(const h of volumeHabitats(world,position,530))add(h.id,h.center,h.radius*.73);
 return out.sort((a,b)=>vlength(vsub(a.point,position))-vlength(vsub(b.point,position))).slice(0,80);
}
function paint(view,p){
 const g=new PixelBrush(view),r=p.seed,variant=Math.floor(r*49)%5;
 if(p.type==='fungi'){
  for(let i=0;i<3;i++){const x=(i-1)*7,y=i===1?-2:1,h=7+Math.floor((r*17+i*3)%7)+(i===1?4:0),w=8+(i===1?3:0);
   g.fillStyle(0x151820,.40).fillEllipse(x,y+1,w+5,4);
   g.fillStyle(0x332c38).fillRect(x-2,y-h,4,h+1);g.fillStyle(0xa6a59a,.82).fillRect(x-1,y-h,2,h);
   const profile=VOLUME_CAVE_BIOMES[p.biome],cap=profile?.cap??0x9d6d86;g.fillStyle(0x2d303f).fillEllipse(x,y-h,w+3,7);g.fillStyle(cap).fillEllipse(x,y-h-2,w,6);g.fillStyle(profile?.highlight??0xbe94ad,.85).fillRect(x-2,y-h-4,3,2);
  }
 }else{
  const palette=p.mineral==='sulfur'?[0x544731,0xb19a56,0xe0c582]:p.mineral==='hematite'?[0x4c3a42,0x93625d,0xc58b76]:p.mineral==='cuprite'?[0x493a39,0xb08359,0xe9b986]:p.mineral==='cassiterite'?[0x414951,0x909eaa,0xc8d7ce]:[0x393844,0x676875,0xa0a5b4];
  for(let i=0;i<4;i++){const x=(i-1.5)*6,y=i%2*4-2,h=5+Math.floor((r*19+i*7)%11);
   g.fillStyle(0x181821,.4).fillEllipse(x,y+2,12,5);const points=[{x:x-5,y},{x:x-3,y:y-h*.62},{x:x+2,y:y-h},{x:x+6,y:y-3},{x:x+5,y:y+1}];
   g.fillStyle(palette[0]).fillPoints(points,true);g.fillStyle(palette[1]).fillPoints([points[1],points[2],points[3],{x:x+1,y:y-1}],true);g.lineStyle(1.6,palette[2],.70).lineBetween(points[1].x,points[1].y,points[2].x,points[2].y);
  }
 }
}
export function attachVolumeCaveDecor(scene,state){
 const pool=new Map();let anchor=null,revision=-1,lastBand=null,lastDraw=performance.now();
 state.drawCaveDecor=()=>{
  const player=state.actor.position,depth=volumeDepth(state.world,player),now=performance.now(),dt=Math.max(0,Math.min(90,now-lastDraw));lastDraw=now;
  const rev=state.world.edits.size,band=depth<20?0:depth<45?1:2;
  if(!anchor||vlength(vsub(player,anchor))>95||rev!==revision||band!==lastBand){
   anchor=[...player];revision=rev;lastBand=band;const next=new Map();
   for(const p of volumeCaveDecorCandidates(state.world,player)){let old=pool.get(p.id);if(!old){p.view=scene.add.graphics();paint(p.view,p);p.opacity=0;next.set(p.id,p);}else{Object.assign(old,p);old.retiring=false;pool.delete(p.id);next.set(p.id,old);}}
   for(const [id,p] of pool){p.retiring=true;next.set(id,p);}pool.clear();for(const [id,p] of next)pool.set(id,p);
  }
  const lights=[];let visibleCount=0,entranceVisible=0,maximumAlpha=0;
  for(const [id,p] of pool){
   const q=projectPlanetPoint(state.camera,p.point),d=vlength(vsub(p.point,player)),shallow=state.camera.cutaway<.70;
   const nearScreen=q&&q.x>=-65&&q.x<=state.camera.width+65&&q.y>=-65&&q.y<=state.camera.height+65;
   const suitable=nearScreen&&!p.retiring&&d<850&&Math.abs(volumeDepth(state.world,p.point)-depth)<(shallow?155:110);
   if(suitable&&now-(p.visibleAt??-Infinity)>180){
    p.visibleAt=now;const head=vadd(p.point,vscale(vnorm(p.point),10));
    // At the mouth, camera visibility rather than player-head LOS determines
    // whether the visible slope decor is already present before descent.
    if(shallow){const h=projectPlanetPoint(state.camera,head),ray=h&&planetScreenRay(state.camera,h.x,h.y);p.visible=Boolean(ray)&&lineClearVolume(state.world,ray.origin,head);}
    else p.visible=lineClearVolume(state.world,vadd(player,vscale(state.actor.frame.up,16)),head);
   }
   const aperture=suitable&&state.renderer.isSectionVisible(p.point,state.camera,true),target=suitable&&p.visible&&aperture?volumeDistanceFade(d,shallow?500:330,shallow?800:520):0;
   p.opacity+=(target-p.opacity)*(1-Math.exp(-dt/(target>p.opacity?180:190)));
   if(p.retiring&&p.opacity<.012){p.view.destroy();pool.delete(id);continue;}
   if(!q||p.opacity<.012){p.view.setVisible(false);continue;}
   p.view.setVisible(true).setAlpha(p.opacity).setPosition(q.x,q.y).setScale(q.scale).setDepth(volumeRenderDepth(state.camera,q));
   visibleCount++;maximumAlpha=Math.max(maximumAlpha,p.opacity);if(id.includes(':arch:'))entranceVisible++;
   if(p.type==='fungi'&&d<180)lights.push({position:vadd(p.point,vscale(vnorm(p.point),10)),strength:.20*p.opacity,color:VOLUME_CAVE_BIOMES[p.biome]?.light??[.07,.15,.13],radius:45,d});
  }
  state.caveDecorMetrics={prepared:pool.size,visible:visibleCount,entranceVisible,maximumAlpha};
  return lights.sort((a,b)=>a.d-b.d).slice(0,5);
 };
 scene.events.once('shutdown',()=>{for(const p of pool.values())p.view.destroy();pool.clear();});
}
