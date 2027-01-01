import {industrialGuideUnlocked,industrialGuideTarget} from './volume-industrial-guide.js';
import {volumeIceDistrict,volumeDepth,vnorm,vsub,vscale,vdot,vlength} from '../shared/simulation/planet-volume.js';
import {volumeCopperSurvey} from '../shared/simulation/volume-copper-survey.js';

// Coarse field leads from the landing survey, not a mineral detector.
// Distance follows the sphere; arrow follows the visible camera tangent.
export function volumeSiteBearing(world,position,camera,site){
 if(!site)return null;
 const up=vnorm(position),cos=Math.max(-1,Math.min(1,vdot(up,site.radial))),distance=Math.acos(cos)*world.radius;
 const tangent=vsub(site.radial,vscale(up,cos)),dir=vlength(tangent)>.001?vnorm(tangent):null;
 const x=dir?vdot(dir,camera.right):0,y=dir?vdot(dir,camera.up):0;
 return {distance,near:distance<(site.range??110),angle:Math.atan2(x,y)*180/Math.PI};
}
export const volumeWaterBearing=(world,position,camera)=>volumeSiteBearing(world,position,camera,volumeIceDistrict(world));
export const volumeCopperBearing=(world,position,camera)=>volumeSiteBearing(world,position,camera,volumeCopperSurvey(world));
export const volumeIndustrialEntranceBearing=(world,position,camera)=>volumeSiteBearing(world,position,camera,world.entrances?.[0]);
const guides={deep:{title:'Глубокая минерализация',near:'Первый вход · спустись за железной шахтой',bearing:volumeIndustrialEntranceBearing},water:{title:'Мерзлотный район',near:'Район достигнут · ищи голубые обнажения',bearing:volumeWaterBearing},copper:{title:'Медный район',near:'Район достигнут · проверь куприт резаком',bearing:volumeCopperBearing}};
export function attachVolumeWaterNavigation(scene,state){
 const panel=document.createElement('section');panel.id='volume-water-guide';panel.className='panel volume-water-guide';panel.hidden=true;panel.innerHTML='<header><span>ПОЛЕВОЙ ОРИЕНТИР</span><button aria-label="Скрыть ориентир">×</button></header><div class="water-lead-row"><i aria-hidden="true">▲</i><div><strong></strong><small></small></div></div>';document.body.append(panel);
 let mode=null,last=-Infinity;const arrow=panel.querySelector('i'),detail=panel.querySelector('small'),title=panel.querySelector('strong');
 const switchMode=(name,value=mode!==name)=>{mode=value?name:null;state.setIndustrialGuide?.(mode==='deep');if(mode){title.textContent=guides[mode].title;panel.dataset.lead=mode;}else delete panel.dataset.lead;panel.hidden=!mode;last=-Infinity;return Boolean(mode);};
 state.toggleWaterLead=value=>switchMode('water',value);state.toggleCopperLead=value=>switchMode('copper',value);state.toggleIndustrialLead=value=>switchMode('deep',value);panel.querySelector('button').onclick=()=>switchMode(mode,false);
 state.drawWaterLead=time=>{
  const progress=scene.snapshot?.research?.volume??{};panel.hidden=!mode||(mode==='deep'?!industrialGuideUnlocked(progress)||!industrialGuideTarget(state.world,progress):!progress.testAccess&&!(progress.ironDelivered>=1))||scene.inBag||state.menuOpen||volumeDepth(state.world,state.actor.position)>24;
  if(panel.hidden||!state.camera||time-last<120)return;last=time;const guide=guides[mode],b=guide.bearing(state.world,state.actor.position,state.camera);if(!b){arrow.style.opacity='0';detail.textContent='Разведка не выявила уверенной зоны';return;}arrow.style.transform=`rotate(${b.angle}deg)`;arrow.style.opacity=b.near?'.35':'1';detail.textContent=b.near?guide.near:`${Math.round(b.distance/10)*10} м · наземный ориентир`;
 };
 scene.events.once('shutdown',()=>panel.remove());
}
