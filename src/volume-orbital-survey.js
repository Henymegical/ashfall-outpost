import {vadd,vsub,vscale,vnorm,vlength,vdot} from '../shared/simulation/planet-volume.js';
const clamp=x=>Math.max(0,Math.min(1,x)),smooth=x=>x*x*(3-2*x),lerp=(a,b,t)=>vadd(a,vscale(vsub(b,a),t));
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const createOrbitalSurvey=()=>({active:false,amount:0,health:100});
export function advanceOrbitalSurvey(state,dt){
 const time=Math.max(0,Math.min(250,Number(dt)||0));state.amount=clamp(state.amount+(state.active?time/2600:-time/1700));return smooth(state.amount);
}
// Observation only: move the exact existing camera, not the actor, terrain,
// save, inventory, mission or planet. No menu replacement during the ascent.
export function orbitalSurveyCamera(base,position,t){
 t=clamp(t);if(!t)return base;
 const radial=vnorm(position),target=lerp(base.target,[0,0,0],t),eye=lerp(base.eye,vscale(radial,10800),t),view=vnorm(vsub(target,eye));
 let right=vnorm(vsub(base.right,vscale(view,vdot(base.right,view))));if(vlength(right)<.001)right=vnorm(cross(base.up,view));
 const up=vnorm(cross(right,view)),distance=vlength(vsub(eye,target)),scale=base.scale+(base.height/(2*Math.tan(55*Math.PI/360))-base.scale)*t;
 return {...base,eye,target,view,right,up,distance,scale,perspective:(base.perspective??1)+(1-(base.perspective??1))*t,near:base.near+(10-base.near)*t,far:base.far+(22000-base.far)*t,orbitBlend:t};
}
export function attachOrbitalSurvey(scene,state){
 const survey=createOrbitalSurvey();state.orbitalSurvey=survey;
 const panel=document.createElement('section');panel.id='volume-orbital-survey';panel.hidden=true;panel.className='panel';panel.innerHTML='<strong>ОРБИТАЛЬНЫЙ ОБЗОР</strong><small>Наблюдение с высоты · персонаж остаётся на поверхности</small><button type="button">Вернуться к игроку · Esc</button>';document.body.append(panel);
 state.beginOrbitalSurvey=()=>{
  if(scene.snapshot?.research?.volume?.firstDeparture!==1||state.frameDepth>25||scene.snapshot?.phase==='wave'||scene.inBag||state.menuOpen||scene.building||state.mining||state.serverMining||state.levelMode||state.headPlacement||state.orbitalSurvey.active||state.orbitalSurvey.amount>0)return false;
  survey.active=true;survey.health=state.actor.health;panel.hidden=false;return true;
 };
 state.endOrbitalSurvey=()=>{survey.active=false;};
 state.updateOrbitalSurvey=dt=>{
  if(survey.active&&(scene.snapshot?.phase==='wave'||state.actor.health<survey.health||state.frameDepth>25||scene.inBag||state.menuOpen))survey.active=false;
  const t=advanceOrbitalSurvey(survey,dt);panel.hidden=!survey.active&&t<.001;document.body.classList.toggle('volume-orbit-observing',t>.65);scene.game.canvas.style.opacity=t>.08?String(1-smooth(clamp((t-.08)/.54))):'';return t;
 };
 const escape=e=>{if((survey.active||survey.amount>0)&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();state.endOrbitalSurvey();}};
 window.addEventListener('keydown',escape,true);panel.querySelector('button').onclick=()=>state.endOrbitalSurvey();
 scene.events.once('shutdown',()=>{window.removeEventListener('keydown',escape,true);panel.remove();scene.game.canvas.style.opacity='';document.body.classList.remove('volume-orbit-observing');});
 return survey;
}
