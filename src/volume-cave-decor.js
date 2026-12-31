import {volumeRenderDepth} from './volume-occlusion.js';
import {lineClearVolume} from '../shared/simulation/volume-combat.js';
import {PixelBrush} from './pixel-brush.js';
import {projectPlanetPoint,planetTangentBasis} from '../shared/simulation/planet-camera.js';
import {volumeHabitats,volumeDepth,volumeGeology,sampleVolumeDensity,vnorm,vlength,vsub,vscale,vadd} from '../shared/simulation/planet-volume.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';

const hash=(text,seed)=>{let h=seed>>>0;for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619);return (h>>>0)/4294967295;};
function floor(world,p){if(sampleVolumeDensity(world,p)>-5)return null;return raycastVolume(world,p,vscale(vnorm(p),-1),160)?.point??null;}
function candidates(world,position){
 const out=[];
 const add=(id,center,extent,kindHint)=>{
  if(vlength(vsub(center,position))>480)return;
  const frame=planetTangentBasis(center),r=hash(id,world.seed),count=2+Math.floor(r*2);
  for(let i=0;i<count;i++){
   const key=id+':'+i,a=(i/count+r)*Math.PI*2,l=extent*(.55+hash(key,world.seed^0x98b)*.25);
   const p=vadd(center,vadd(vscale(frame.right,Math.cos(a)*l),vscale(frame.forward,Math.sin(a)*l))),point=floor(world,p);
   if(!point||volumeDepth(world,point)<25||vlength(vsub(point,position))>470)continue;
   const mineral=volumeGeology(world,vadd(point,vscale(vnorm(point),-3)));
   const type=kindHint??(hash(key,world.seed^0x11)> .54?'fungi':mineral==='stone'||mineral==='ore'?'shale':'mineral');
   out.push({id:key,point,type,mineral,seed:r+i*.79});
  }
 };
 for(const mouth of world.entrances){
  for(let i=1;i<mouth.tunnel.length;i++){
   const a=mouth.tunnel[i-1],b=mouth.tunnel[i],mid=vadd(a,vscale(vsub(b,a),.5));add(mouth.id+':arch:'+i,mid,36,i%2?'fungi':'shale');
  }
  add(mouth.id+':chamber',mouth.chamber,75);
  for(let i=0;i<mouth.lobes.length;i++)add(mouth.id+':lobe:'+i,mouth.lobes[i].center,46);
 }
 for(const h of volumeHabitats(world,position,470))add(h.id,h.center,h.radius*.73);
 return out.slice(0,80);
}
function paint(view,p){
 const g=new PixelBrush(view),r=p.seed,variant=Math.floor(r*49)%5;
 if(p.type==='fungi'){
  for(let i=0;i<3;i++){const x=(i-1)*7,y=i===1?-2:1,h=7+Math.floor((r*17+i*3)%7)+(i===1?4:0),w=8+(i===1?3:0);
   g.fillStyle(0x151820,.40).fillEllipse(x,y+1,w+5,4);
   g.fillStyle(0x332c38).fillRect(x-2,y-h,4,h+1);g.fillStyle(0xa6a59a,.82).fillRect(x-1,y-h,2,h);
   const cap=variant%2?0x699b91:0x9d6d86;g.fillStyle(0x2d303f).fillEllipse(x,y-h,w+3,7);g.fillStyle(cap).fillEllipse(x,y-h-2,w,6);g.fillStyle(variant%2?0xa2c8a9:0xbe94ad,.85).fillRect(x-2,y-h-4,3,2);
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
 const pool=new Map();let anchor=null,revision=-1;
 state.drawCaveDecor=()=>{
  const player=state.actor.position,depth=volumeDepth(state.world,player);
  if(depth<20){for(const p of pool.values())p.view.setVisible(false);return [];}
  const rev=state.world.edits.size;
  if(!anchor||vlength(vsub(player,anchor))>95||rev!==revision){
   anchor=[...player];revision=rev;const next=new Map();
   for(const p of candidates(state.world,player)){let old=pool.get(p.id);if(!old){p.view=scene.add.graphics();paint(p.view,p);}else{p.view=old.view;pool.delete(p.id);}next.set(p.id,p);}
   for(const p of pool.values())p.view.destroy();pool.clear();for(const [id,p] of next)pool.set(id,p);
  }
  const lights=[];
  for(const p of pool.values()){
   const q=projectPlanetPoint(state.camera,p.point),d=vlength(vsub(p.point,player));
   if(!q||d>480||Math.abs(volumeDepth(state.world,p.point)-depth)>100){p.view.setVisible(false);continue;}
   const now=performance.now();if(now-(p.visibleAt??-Infinity)>180){p.visibleAt=now;p.visible=lineClearVolume(state.world,vadd(player,vscale(state.actor.frame.up,16)),vadd(p.point,vscale(vnorm(p.point),10)));}
   if(!p.visible||!state.renderer.isSectionVisible(vadd(p.point,vscale(vnorm(p.point),10)),state.camera)){p.view.setVisible(false);continue;}
   p.view.setVisible(true).setPosition(q.x,q.y).setScale(q.scale).setDepth(volumeRenderDepth(state.camera,q));
   if(p.type==='fungi'&&d<180)lights.push({position:vadd(p.point,vscale(vnorm(p.point),10)),strength:.20,color:[.07,.15,.13],radius:45,d});
  }
  return lights.sort((a,b)=>a.d-b.d).slice(0,5);
 };
 scene.events.once('shutdown',()=>{for(const p of pool.values())p.view.destroy();pool.clear();});
}
