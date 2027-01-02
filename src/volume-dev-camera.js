// Free orbit is the normal visual camera. Keep the old opt-in mode only
// as an explicit developer comparison, not a required gameplay switch.
import {INTERIOR_PITCH,INTERIOR_MIN_PITCH,INTERIOR_MAX_PITCH} from './volume-interior-camera.js';
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
export function createVolumeDevCamera({normal=false}={}){return {normal,enabled:normal,dragging:false,yawOffset:0,pitchOffset:0,targetYaw:0,targetPitch:0,x:0,y:0};}
export function setVolumeDevCamera(camera,enabled){
 camera.enabled=Boolean(enabled);camera.dragging=false;camera.yawOffset=0;camera.pitchOffset=0;camera.targetYaw=0;camera.targetPitch=0;return camera.enabled;
}
export function devCameraPose(camera,yaw,pitch,cutaway=0){
 if(!camera.enabled)return {yaw,pitch};
 // The open surface permits grazing views. Under a solid cave roof the
 // useful optical range follows the opening smoothly, rather than letting
 // a horizontal camera look through a dark section cap and hide the floor.
 const t=clamp((cutaway-.12)/.76,0,1),cave=t*t*(3-2*t);
 const minimum=camera.normal?Math.PI/36+(2*Math.PI/9-Math.PI/36)*cave:Math.PI/36;
 return {yaw:yaw+camera.yawOffset,pitch:clamp(pitch+camera.pitchOffset,minimum,Math.PI*17/36)};
}
// A negative near plane exposes geometry behind the actual eye. Free
// camera views use a positive near plane even at grazing angles.
export function devCameraNear(){return 3;}
export function devCameraMovementYaw(camera,normalYaw){return camera?.enabled?normalYaw+camera.yawOffset:normalYaw;}
// A held movement direction is a commitment by the player. Keep its basis
// across an automatic shoulder search or entrance handover; only explicit
// camera input or a new movement command may steer it. Otherwise a blocked
// tunnel shoulder can reverse W while the explorer is trying to retreat.
export function volumeMovementHeading(state,x,y,dt=16){
 const requested=devCameraMovementYaw(state.devCamera,state.yaw),visible=state.camera?.interior?state.camera.yaw:requested,angle=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b)),prior=state.movementHeading;
 // Short releases between keys are part of the same manoeuvre: do not
 // replace the basis with an automatic shoulder that just moved behind us.
 // After a deliberate pause, the visible camera becomes the fresh basis.
 if(prior){prior.yaw+=angle(requested,prior.requested);prior.requested=requested;}
 if(!x&&!y){if(prior&&state.camera?.interior){prior.idle=(prior.idle??0)+Math.max(0,dt);if(prior.idle<300)return prior.yaw;}state.movementHeading=null;return visible;}
 if(!prior){state.movementHeading={x,y,requested,yaw:visible,idle:0};return visible;}
 prior.x=x;prior.y=y;prior.idle=0;return prior.yaw;
}
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
export function dragVolumeDevCamera(camera,dx,dy,pitch){
 if(!camera.enabled||!camera.dragging||!Number.isFinite(dx)||!Number.isFinite(dy))return;
 if(camera.normal){camera.targetYaw=wrap(camera.targetYaw-dx*.006);camera.targetPitch=clamp(pitch+camera.targetPitch+dy*.004,camera.interior?INTERIOR_MIN_PITCH:Math.PI/36,camera.interior?INTERIOR_MAX_PITCH:Math.PI*17/36)-pitch;return;}
 camera.yawOffset=(camera.yawOffset-dx*.006)%(2*Math.PI);
 camera.pitchOffset=clamp(pitch+camera.pitchOffset+dy*.004,Math.PI/36,Math.PI*17/36)-pitch;
}
export function advanceVolumeFreeCamera(camera,dt){
 if(!camera?.normal||!camera.enabled)return;
 const t=1-Math.exp(-Math.max(1,Math.min(100,dt||16))/54),yaw=wrap(camera.targetYaw-camera.yawOffset),pitch=camera.targetPitch-camera.pitchOffset;
 camera.yawOffset=Math.abs(yaw)<.0008?camera.targetYaw:wrap(camera.yawOffset+yaw*t);
 camera.pitchOffset=Math.abs(pitch)<.0008?camera.targetPitch:camera.pitchOffset+pitch*t;
}
export function resetVolumeFreeCamera(camera){
 if(!camera)return;camera.dragging=false;camera.targetYaw=0;camera.targetPitch=0;
 if(!camera.normal){camera.yawOffset=0;camera.pitchOffset=0;}
}
export function attachVolumeDevCamera(scene,state,dock){
 const legacy=new URLSearchParams(location.search).get('cameraLegacy')==='1',dev=createVolumeDevCamera({normal:!legacy}),canvas=scene.game.canvas;state.devCamera=dev;
 const button=document.createElement('button');button.type='button';button.id=legacy?'volume-dev-camera':'volume-camera-reset';button.className='panel';button.textContent=legacy?'Камера DEV':'Сброс ракурса';button.title=legacy?'Тест: зажми колёсико и веди мышь. Выключи для обычной камеры.':'Средняя кнопка мыши — свободный ракурс. В недрах можно смотреть вниз и вверх. Нажми для сброса.';if(legacy)button.setAttribute('aria-pressed','false');dock.prepend(button);
 const stop=()=>{dev.dragging=false;canvas.classList.remove('exostratum-dev-drag');};
 const toggle=()=>{stop();if(legacy){setVolumeDevCamera(dev,!dev.enabled);button.setAttribute('aria-pressed',String(dev.enabled));scene.message(dev.enabled?'DEV: зажми колёсико мыши и вращай камеру':'Обычная камера восстановлена');}else {resetVolumeFreeCamera(dev);scene.message('Стандартный ракурс камеры');}button.blur();};
 state.beginTouchOrbit=()=>{if(dev.normal&&!scene.inBag&&!state.menuOpen){dev.dragging=true;return true;}return false;};
 state.dragTouchOrbit=(dx,dy)=>dragVolumeDevCamera(dev,dx,dy,state.interiorActive?INTERIOR_PITCH:Math.PI/4+state.cutaway*Math.PI/12);
 state.endTouchOrbit=()=>{dev.dragging=false;};
 const down=e=>{
  if(e.button!==1||!dev.enabled||scene.inBag||state.menuOpen||state.touchEnabled)return;
  e.preventDefault();e.stopPropagation();dev.dragging=true;dev.x=e.clientX;dev.y=e.clientY;canvas.classList.add('exostratum-dev-drag');
 };
 const move=e=>{
  if(!dev.dragging||state.touchEnabled)return;if(!(e.buttons&4)||!dev.enabled||scene.inBag||state.menuOpen){stop();return;}
  e.preventDefault();dragVolumeDevCamera(dev,e.clientX-dev.x,e.clientY-dev.y,state.interiorActive?INTERIOR_PITCH:Math.PI/4+state.cutaway*Math.PI/12);dev.x=e.clientX;dev.y=e.clientY;
 };
 const up=e=>{if(e.button===1)stop();};
 const aux=e=>{if(dev.enabled&&e.button===1)e.preventDefault();};
 button.addEventListener('click',toggle);canvas.addEventListener('pointerdown',down,true);canvas.addEventListener('auxclick',aux);window.addEventListener('pointermove',move,{passive:false});window.addEventListener('pointerup',up);window.addEventListener('pointercancel',stop);window.addEventListener('blur',stop);
 scene.events.once('shutdown',()=>{stop();button.remove();canvas.removeEventListener('pointerdown',down,true);canvas.removeEventListener('auxclick',aux);window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',stop);window.removeEventListener('blur',stop);});
}
