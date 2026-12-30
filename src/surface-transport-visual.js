import {dockKey,nearbyRecoverableCargo} from '../shared/simulation/surface-transport.js';
import {MATERIALS} from '../shared/simulation/materials.js';
import {projectSurface} from '../shared/simulation/terrain.js';
import {PixelBrush} from './pixel-brush.js';
import {nearCamera} from './render-culling.js';
const xy=(x,y)=>({x,y}),INK=0x171b26;
const poly=(g,color,points,alpha=1)=>{g.fillStyle(color,alpha).fillPoints(points,true);g.lineStyle(1.6,INK,alpha).strokePoints(points,true);};
function paintCargo(view,carrier,ground,goal,time){
 const moving=['outbound','returning'].includes(carrier.status),low=carrier.status==='stranded',lift=low?3:moving?39:19;
 const bob=low?0:Math.round(Math.sin(time*.006+carrier.x*.012)*1.6),g=new PixelBrush(view.clear().setPosition(ground.x,ground.y));
 const dx=(goal?.x??ground.x+1)-ground.x,dy=(goal?.y??ground.y)-ground.y,length=Math.hypot(dx,dy)||1;
 const a=length>1?{x:dx/length,y:dy/length}:view.cargoFacing??{x:1,y:0};view.cargoFacing=a;const n={x:-a.y,y:a.x};
 const pt=(u,v,z=0)=>xy(a.x*u+n.x*v,a.y*u+n.y*v-z-lift-bob);
 g.fillStyle(0x121722,low?.44:.26).fillEllipse(0,0,33,13);
 if(!low)g.fillStyle(moving?0x9bd5df:0x71899a,moving?.23:.12).fillEllipse(0,-lift*.40,24,7);
 if(moving){for(let i=0;i<3;i++){const f=((time*.0028+i*.31)%1),p=pt(-11-f*14,(i-1)*4,1);g.fillStyle(0xa6c8c0,.34*(1-f)).fillRect(p.x,p.y,1.6,1.6);}}
 poly(g,0x303a49,[pt(-16,-8,2),pt(7,-10,2),pt(16,-4,2),pt(16,6,2),pt(4,10,2),pt(-14,8,2)]);
 poly(g,0x6e8586,[pt(-15,-8,7),pt(6,-10,7),pt(14,-4,7),pt(13,5,7),pt(3,8,7),pt(-13,6,7)]);
 poly(g,0x354956,[pt(-13,-6,9),pt(5,-8,9),pt(12,-2,9),pt(4,6,9),pt(-11,5,9)]);
 if(carrier.count){
  const color=MATERIALS[carrier.resource]?.color??0xae987b;
  poly(g,0x594c49,[pt(-9,-5,9),pt(7,-6,9),pt(7,5,9),pt(-9,6,9)]);
  poly(g,color,[pt(-9,-5,15),pt(7,-6,15),pt(7,5,15),pt(-9,6,15)]);
  for(const z of [-4,3]){const u=pt(z,-6,16),v=pt(z,5,16);g.lineStyle(1.6,0xc1bba4,.77).lineBetween(u.x,u.y,v.x,v.y);}
 }
 const status=carrier.status==='stranded'||carrier.status==='waiting-buffer'?0xf0af76:carrier.status==='waiting-power'?0x74868d:0xafe4d9;
 const lamp=pt(11,0,8);g.fillStyle(status).fillRect(lamp.x-1.6,lamp.y-1.6,3.2,3.2);
 for(const sign of [-1,1]){const v=pt(-9,sign*8,2);g.fillStyle(0x8dc5cb,.65).fillRect(v.x-2,v.y-1,4,2);}
 view.setDepth(10000+ground.y+.20);
}
export function updateSurfaceCargoVisual(scene,state,time=0,sample=p=>p){
 const views=scene.surfaceCargoViews??=new Map(),docks=new Map((scene.units??[]).filter(p=>p.kind==='dock').map(p=>[dockKey(p),p])),active=new Set();
 for(const carrier of state?.carriers??[]){
  const p=sample(carrier)??carrier,ground=projectSurface(p.x,p.y);
  if(!nearCamera(scene,ground.x,ground.y,160))continue;
  active.add(carrier.id);let view=views.get(carrier.id);
  if(!view?.scene){view=scene.add.graphics().setName('surface-cargo-'+carrier.id);views.set(carrier.id,view);}
  const dest=docks.get(carrier.returning?carrier.source:carrier.target),goal=dest?projectSurface(dest.x+dest.w/2,dest.y+dest.h/2):null;
  paintCargo(view,p,ground,goal,time);
 }
 for(const [id,view] of views)if(!active.has(id)){if(view?.scene)view.destroy();views.delete(id);}
}
export function hideSurfaceCargoVisual(scene){for(const view of scene.surfaceCargoViews?.values()??[])if(view?.scene)view.destroy();scene.surfaceCargoViews?.clear();}
export function surfaceCargoHint(state,position){
 const c=nearbyRecoverableCargo(state,position);return c?{id:c.id,text:'T — забрать груз: '+(MATERIALS[c.resource]?.short??'Сырьё')+' ×'+c.count}:null;
}
