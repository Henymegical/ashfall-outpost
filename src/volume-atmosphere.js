import {fogBankTexture} from './atmosphere.js';
import {fogPreference} from './fog-settings.js';
import {localPlanetCells,chartRadial,stablePlanetHash} from '../shared/simulation/planet-sphere.js';
import {VOLUME_GRID_SIZE} from '../shared/simulation/volume-grid.js';
import {planetTangentBasis,projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {planetSurfaceRadius,volumeHabitats,volumeDepth,vnorm,vsub,vlength,vadd,vscale,sampleVolumeDensity} from '../shared/simulation/planet-volume.js';
import {lineClearVolume} from '../shared/simulation/volume-combat.js';
import {volumeRenderDepth} from './volume-occlusion.js';
const smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);};
const hash=(a,seed)=>stablePlanetHash(a,seed)/4294967295;

export function exteriorMistBanks(world,position){
 const cells=localPlanetCells(position,{cell:384,span:1550,size:VOLUME_GRID_SIZE}),out=[];
 for(const a of cells){
  const n=chartRadial(a.face,(a.i+.24+.52*hash(a,world.seed^0x21))*384,(a.j+.24+.52*hash(a,world.seed^0x92))*384,VOLUME_GRID_SIZE),point=vscale(n,planetSurfaceRadius(world,n));
  const dist=vlength(vsub(point,position)),r=hash(a,world.seed^0xa7);if(dist>1390||r<.37)continue;
  const seed=hash(a,world.seed^0x19),frame=planetTangentBasis(n);
  out.push({id:'s:'+a.face+':'+a.i+':'+a.j,point,frame,seed,width:190+seed*170,height:73+seed*61,altitude:26+seed*42,variant:Math.floor(seed*3),dist});
 }
 return out.sort((a,b)=>a.dist-b.dist).slice(0,20);
}
function interiorMistBanks(world,position){
 const out=[],add=(id,p,radius,seed)=>{
  if(vlength(vsub(p,position))>520||sampleVolumeDensity(world,p)>-9||volumeDepth(world,p)<28)return;
  out.push({id:'c:'+id,point:p,frame:planetTangentBasis(p),seed,width:Math.min(170,radius*1.7),height:Math.min(72,radius*.7),altitude:0,variant:Math.floor(seed*3)%3,dist:vlength(vsub(p,position)),cave:true});
 };
 for(const h of volumeHabitats(world,position,550))add(h.id,h.center,h.radius,(h.hash%991)/991);
 for(const m of world.entrances){
  if(vlength(vsub(m.chamber,position))>880)continue;
  for(let i=2;i<m.tunnel.length;i++)add(m.id+':'+i,m.tunnel[i],55,((i*37+m.index*65)%100)/100);
  add(m.id+':chamber',m.chamber,95,.47);
 }
 return out.sort((a,b)=>a.dist-b.dist).slice(0,12);
}
export function mistCenter(bank,time,layer=0){
 const t=time*.0001+bank.seed*13,drift=vadd(vscale(bank.frame.right,Math.sin(t)*25+layer*11),vscale(bank.frame.forward,Math.cos(t*.71)*17-layer*7));
 return vadd(vadd(bank.point,drift),vscale(bank.frame.up,bank.altitude+layer*14));
}
export function attachVolumeAtmosphere(scene,state){
 const pool=new Map(),world=state.world;let anchor=null,lastRefresh=-Infinity,depthBefore=-1000;
 for(const cave of [false,true])for(let variant=0;variant<3;variant++)fogBankTexture(scene,cave,variant);
 function install(time){
  const pos=state.actor.position,depth=volumeDepth(world,pos);if(anchor&&vlength(vsub(pos,anchor))<135&&time-lastRefresh<2100&&Math.abs(depth-depthBefore)<45)return;
  anchor=[...pos];depthBefore=depth;lastRefresh=time;
  const descriptors=[...(depth<55?exteriorMistBanks(world,pos):[]),...(depth>12?interiorMistBanks(world,pos):[])],ids=new Set(descriptors.map(p=>p.id));
  for(const p of descriptors){
   if(pool.has(p.id)){const existing=pool.get(p.id);existing.bank=p;existing.retire=false;continue;}
   const views=[0,1].map(layer=>scene.add.image(0,0,fogBankTexture(scene,Boolean(p.cave),(p.variant+layer)%3)).setVisible(false).setName('volume-world-mist'));
   pool.set(p.id,{bank:p,views,born:time,retire:false,los:true,losAt:-Infinity});
  }
  for(const [id,p] of pool)if(!ids.has(id)&&!p.retire)p.retire=time;
 }
 state.drawAtmosphere=(time)=>{
  if(!fogPreference.enabled){for(const p of pool.values())for(const v of p.views)v.setVisible(false);state.mistMetrics={banks:pool.size,visible:0};return;}
  install(time);const depth=volumeDepth(world,state.actor.position),camera=state.camera;
  for(const [id,p] of pool){
   const b=p.bank,transition=b.cave?smooth((depth-10)/40):1-smooth((depth-16)/55),retire=p.retire?1-smooth((time-p.retire)/300):1,fade=smooth((time-p.born)/330)*retire;
   if(p.retire&&retire<=0){p.views.forEach(v=>v.destroy());pool.delete(id);continue;}
   if(b.cave&&time-p.losAt>230){p.losAt=time;p.los=lineClearVolume(world,vadd(state.actor.position,vscale(state.actor.frame.up,17)),mistCenter(b,time));}
   for(let layer=0;layer<p.views.length;layer++){
    const v=p.views[layer],center=mistCenter(b,time,layer),q=projectPlanetPoint(camera,center);
    if(!q||transition*fade<.015||b.cave&&!p.los||q.x< -300||q.y< -180||q.x>camera.width+300||q.y>camera.height+180){v.setVisible(false);continue;}
    const rangeFade=1-smooth((vlength(vsub(center,state.actor.position))-(b.cave?300:930))/(b.cave?230:450));
    // Two soft ellipsoid layers at different physical heights: rotation
    // and motion create actual parallax, never a camera-attached ground slab.
    v.setVisible(true).setPosition(q.x,q.y).setDisplaySize(b.width*q.scale*(1-layer*.14),b.height*q.scale*(1+layer*.13)).setAlpha((b.cave?.38:.31)*transition*fade*rangeFade*(layer?.55:1)).setDepth(volumeRenderDepth(camera,q));
   }
  }
  state.mistMetrics={banks:pool.size,visible:[...pool.values()].reduce((n,p)=>n+p.views.filter(v=>v.visible).length,0)};
 };
 scene.events.once('shutdown',()=>{for(const p of pool.values())p.views.forEach(v=>v.destroy());pool.clear();});
}
