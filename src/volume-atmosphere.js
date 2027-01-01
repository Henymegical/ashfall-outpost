import {volumeStarTint} from './volume-star-visual.js';
import {volumeFogAt} from './volume-distance-fog.js';
import {encodeVolumeSpriteDepth} from './volume-surface-depth.js';
import {fogBankTexture,worldMistView} from './atmosphere.js';
import {fogPreference} from './fog-settings.js';
import {localPlanetCells,chartRadial,stablePlanetHash} from '../shared/simulation/planet-sphere.js';
import {VOLUME_GRID_SIZE} from '../shared/simulation/volume-grid.js';
import {planetTangentBasis,projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {planetSurfaceRadius,volumeHabitats,volumeDepth,vnorm,vsub,vlength,vadd,vscale,vdot,sampleVolumeDensity} from '../shared/simulation/planet-volume.js';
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
 const t=time*(.00036+bank.seed*.00016)+bank.seed*13+layer*2.63,drift=vadd(vscale(bank.frame.right,Math.sin(t)*29+layer*11),vscale(bank.frame.forward,Math.cos(t*.74)*18-layer*7));
 return vadd(vadd(bank.point,drift),vscale(bank.frame.up,bank.altitude+layer*24+Math.sin(t*.63)*(layer?6:2.5)));
}
// The old pseudo-3D weather was a projected three-axis ellipsoid rather
// than a camera-facing image. Use the same covariance on the actual planet.
export function volumeMistQuad(camera,bank,center,layer,time){
 const q=projectPlanetPoint(camera,center);if(!q)return null;
 const heading=.28+(bank.seed-.5)*.8+(layer?.17:-.17),a=Math.cos(heading),b=Math.sin(heading),f=bank.frame;
 const t=time*(.00036+bank.seed*.00016)+bank.seed*13+layer*2.63,breath=1+.09*Math.sin(t*.67+bank.seed*6);
 const major=vscale(vadd(vscale(f.right,a),vscale(f.forward,b)),bank.width*.5*breath*(layer?.86:1));
 const minor=vscale(vadd(vscale(f.right,-b),vscale(f.forward,a)),Math.max(bank.height*.68,bank.width*.235)*(2-breath));
 const vertical=vscale(f.up,Math.max(bank.height*.48,bank.width*(layer?.24:.13)));
 const projected=[major,minor,vertical].map(axis=>{const p=projectPlanetPoint(camera,vadd(center,axis));return p?[p.x-q.x,p.y-q.y]:[vdot(axis,camera.right)*q.scale,-vdot(axis,camera.up)*q.scale];});
 const [[ax,ay],[bx,by],[cx,cy]]=projected,xx=ax*ax+bx*bx+cx*cx,xy=ax*ay+bx*by+cx*cy,yy=ay*ay+by*by+cy*cy;
 const d=Math.hypot(xx-yy,2*xy),length=Math.sqrt(Math.max(1,(xx+yy+d)/2)),breadth=Math.max(length*(layer?.50:.44),Math.sqrt(Math.max(1,(xx+yy-d)/2)));
 const angle=.5*Math.atan2(2*xy,xx-yy);let u=Math.cos(angle),v=Math.sin(angle);if(u*ax+v*ay<0){u=-u;v=-v;}
 // Conditional depth of the ellipsoid's central cross section, projected
 // along the same physical axes as its footprint. The cloud is not a
 // screen-aligned rectangle at a fixed depth; it has a tilted world plane.
 const zAxes=[major,minor,vertical].map(axis=>vdot(axis,camera.view)),xz=ax*zAxes[0]+bx*zAxes[1]+cx*zAxes[2],yz=ay*zAxes[0]+by*zAxes[1]+cy*zAxes[2],det=Math.max(1,xx*yy-xy*xy);
 const dzdx=(yy*xz-xy*yz)/det,dzdy=(xx*yz-xy*xz)/det,limit=Math.hypot(...zAxes);
 return {q,quad:[[0,0],[1,0],[0,1],[1,1]].map(([i,j])=>{const a=(i-.5)*2*length,b=(j-.5)*2*breadth,x=a*u-b*v,y=a*v+b*u,z=Math.max(camera.near+.01,Math.min(camera.far-.01,q.z+Math.max(-limit,Math.min(limit,x*dzdx+y*dzdy))));return {x,y,z,u:i,v:j};}),length,breadth};
}
export function attachVolumeAtmosphere(scene,state,attachFogPipeline=null){
 const pool=new Map(),world=state.world;let anchor=null,depthBefore=-1000,revision=-1,visibleBanks=[];
 for(const cave of [false,true])for(let variant=0;variant<3;variant++)fogBankTexture(scene,cave,variant);
 function install(time){
  const pos=state.actor.position,depth=volumeDepth(world,pos);if(anchor&&vlength(vsub(pos,anchor))<135&&Math.abs(depth-depthBefore)<45&&revision===(state.worldEditRevision??0))return;
  anchor=[...pos];depthBefore=depth;revision=state.worldEditRevision??0;
  const descriptors=[...(depth<55?exteriorMistBanks(world,pos):[]),...(depth>12?interiorMistBanks(world,pos):[])],ids=new Set(descriptors.map(p=>p.id));
  for(const p of descriptors){
   if(pool.has(p.id)){const existing=pool.get(p.id);existing.bank=p;existing.retire=false;continue;}
   const views=[0,1].map(layer=>{const v=scene.add.image(0,0,fogBankTexture(scene,Boolean(p.cave),(p.variant+layer)%3)).setVisible(false).setName('volume-world-mist');worldMistView(v);
    // The alpha-correct fog pipeline clips every surface cloud texel against
    // the actual terrain depth pass. It never writes depth itself, preserving
    // translucent ordering and allowing other wisps to overlap.
    if(!p.cave&&attachFogPipeline){attachFogPipeline(v,0);v.mistDepthFlag=q=>state.surfaceDepthReady?encodeVolumeSpriteDepth(state.camera,q.z,0):3;}
    return v;});
   pool.set(p.id,{bank:p,views,born:time,retire:false,los:!p.cave,losAt:-Infinity});
  }
  for(const [id,p] of pool)if(!ids.has(id)&&!p.retire)p.retire=time;
 }
 state.mistAt=position=>visibleBanks.reduce((best,b)=>Math.max(best,(1-smooth(vlength(vsub(b.center,position))/b.radius))*b.opacity),0);
 state.drawAtmosphere=(time)=>{
  visibleBanks=[];let losBudget=2;
  if(!fogPreference.enabled){for(const p of pool.values())for(const v of p.views)v.setVisible(false);state.mistMetrics={banks:pool.size,visible:0,surfaceVisible:0,depthTested:0,continuous:false};return;}
  install(time);const depth=volumeDepth(world,state.actor.position),camera=state.camera;
  for(const [id,p] of pool){
   const b=p.bank,transition=b.cave?smooth((depth-10)/40):1-smooth((depth-16)/55),retire=p.retire?1-smooth((time-p.retire)/300):1,fade=smooth((time-p.born)/330)*retire;
   if(p.retire&&retire<=0){p.views.forEach(v=>v.destroy());pool.delete(id);continue;}
   if(b.cave&&time-p.losAt>230&&losBudget>0){losBudget--;p.losAt=time;p.los=lineClearVolume(world,vadd(state.actor.position,vscale(state.actor.frame.up,17)),mistCenter(b,time));}
   for(let layer=0;layer<p.views.length;layer++){
    const v=p.views[layer],center=mistCenter(b,time,layer),ellipsoid=volumeMistQuad(camera,b,center,layer,time),q=ellipsoid?.q;
    if(!q||transition*fade<.015||b.cave&&!p.los||q.x< -300||q.y< -180||q.x>camera.width+300||q.y>camera.height+180){v.setVisible(false);continue;}
    const rangeFade=1-smooth((vlength(vsub(center,state.actor.position))-(b.cave?300:930))/(b.cave?230:450));
    // Two soft ellipsoid layers at different physical heights: rotation
    // and motion create actual parallax, never a camera-attached ground slab.
    const phase=time*(.00036+b.seed*.00016)+b.seed*13+layer*2.63,opacity=(b.cave?.37:.57)*transition*fade*rangeFade*(layer?(b.cave?.55:.68):1)*(.78+.22*Math.sin(phase*.83+b.seed*6))*(b.cave?1:1-.65*volumeFogAt(state,center));
    v.volumeStarTint=b.cave?null:volumeStarTint(center,camera.starDirection,camera.cutaway,1,state.surfaceLightField);v.mistQuad=ellipsoid.quad;v.setVisible(true).setPosition(q.x,q.y).setAlpha(opacity).setDepth(volumeRenderDepth(camera,q));visibleBanks.push({center,radius:b.width*.7,opacity});
   }
  }
  state.mistMetrics={banks:pool.size,visible:[...pool.values()].reduce((n,p)=>n+p.views.filter(v=>v.visible).length,0),surfaceVisible:[...pool.values()].filter(p=>!p.bank.cave).reduce((n,p)=>n+p.views.filter(v=>v.visible).length,0),depthTested:[...pool.values()].filter(p=>!p.bank.cave).reduce((n,p)=>n+p.views.filter(v=>v.visible&&v.mistDepthFlag).length,0),continuous:depth<85};
 };
 scene.events.once('shutdown',()=>{for(const p of pool.values())p.views.forEach(v=>v.destroy());pool.clear();});
}
