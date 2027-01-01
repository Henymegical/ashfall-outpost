import {volumeIceDistrict,volumeDepth,vnorm,vsub,vscale,vdot,vlength} from '../shared/simulation/planet-volume.js';

// A coarse field lead from the landing survey, not a mineral detector.
// Distance follows the sphere; arrow follows the visible camera tangent.
export function volumeWaterBearing(world,position,camera){
 const site=volumeIceDistrict(world),up=vnorm(position),cos=Math.max(-1,Math.min(1,vdot(up,site.radial))),distance=Math.acos(cos)*world.radius;
 const tangent=vsub(site.radial,vscale(up,cos)),dir=vlength(tangent)>.001?vnorm(tangent):null;
 const x=dir?vdot(dir,camera.right):0,y=dir?vdot(dir,camera.up):0;
 return {distance,near:distance<110,angle:Math.atan2(x,y)*180/Math.PI};
}
export function attachVolumeWaterNavigation(scene,state){
 const panel=document.createElement('section');panel.id='volume-water-guide';panel.className='panel volume-water-guide';panel.hidden=true;panel.innerHTML='<header><span>ПОЛЕВОЙ ОРИЕНТИР</span><button aria-label="Скрыть ориентир">×</button></header><div class="water-lead-row"><i aria-hidden="true">▲</i><div><strong>Мерзлотный район</strong><small></small></div></div>';document.body.append(panel);
 let active=false,last=-Infinity;const arrow=panel.querySelector('i'),detail=panel.querySelector('small');
 state.toggleWaterLead=(value=!active)=>{active=Boolean(value);panel.hidden=!active;last=-Infinity;return active;};panel.querySelector('button').onclick=()=>state.toggleWaterLead(false);
 state.drawWaterLead=time=>{
  const progress=scene.snapshot?.research?.volume??{};panel.hidden=!active||(!progress.testAccess&&!(progress.ironDelivered>=1))||scene.inBag||state.menuOpen||volumeDepth(state.world,state.actor.position)>24;
  if(panel.hidden||!state.camera||time-last<120)return;last=time;const b=volumeWaterBearing(state.world,state.actor.position,state.camera);arrow.style.transform=`rotate(${b.angle}deg)`;arrow.style.opacity=b.near?'.35':'1';detail.textContent=b.near?'Район достигнут · ищи голубые обнажения':`${Math.round(b.distance/10)*10} м · наземный ориентир`;
 };
 scene.events.once('shutdown',()=>panel.remove());
}
