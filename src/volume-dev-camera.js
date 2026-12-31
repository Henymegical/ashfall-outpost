// Local, opt-in developer camera. The temporary yaw is also used for
// camera-relative movement while enabled. No save or preference changes.
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
export function createVolumeDevCamera(){return {enabled:false,dragging:false,yawOffset:0,pitchOffset:0,x:0,y:0};}
export function setVolumeDevCamera(camera,enabled){
 camera.enabled=Boolean(enabled);camera.dragging=false;camera.yawOffset=0;camera.pitchOffset=0;return camera.enabled;
}
export function devCameraPose(camera,yaw,pitch){
 if(!camera.enabled)return {yaw,pitch};
 return {yaw:yaw+camera.yawOffset,pitch:clamp(pitch+camera.pitchOffset,Math.PI/36,Math.PI*17/36)};
}
// Extend only the test camera clipping volume toward the hybrid projection's
// virtual eye. Do not change the ordinary view, game camera target, or zoom.
export function devCameraNear(camera,pitch,cutaway=0,distance=580){
 if(!camera?.enabled)return 3;
 const low=clamp((Math.PI/4-pitch)/(Math.PI/4-Math.PI/36),0,1);
 return 3-distance*3.1*low*(1-clamp(cutaway*2,0,1));
}
export function devCameraMovementYaw(camera,normalYaw){return camera?.enabled?normalYaw+camera.yawOffset:normalYaw;}
export function dragVolumeDevCamera(camera,dx,dy,pitch){
 if(!camera.enabled||!camera.dragging||!Number.isFinite(dx)||!Number.isFinite(dy))return;
 camera.yawOffset=(camera.yawOffset-dx*.006)%(2*Math.PI);
 camera.pitchOffset=clamp(pitch+camera.pitchOffset+dy*.004,Math.PI/36,Math.PI*17/36)-pitch;
}
export function attachVolumeDevCamera(scene,state,dock){
 const dev=createVolumeDevCamera(),canvas=scene.game.canvas;state.devCamera=dev;
 const button=document.createElement('button');button.type='button';button.id='volume-dev-camera';button.className='panel';button.textContent='Камера DEV';button.title='Тест: зажми колёсико и веди мышь. Выключи для обычной камеры.';button.setAttribute('aria-pressed','false');dock.prepend(button);
 const stop=()=>{dev.dragging=false;canvas.classList.remove('ashfall-dev-drag');};
 const toggle=()=>{stop();setVolumeDevCamera(dev,!dev.enabled);button.setAttribute('aria-pressed',String(dev.enabled));scene.message(dev.enabled?'DEV: зажми колёсико мыши и вращай камеру':'Обычная камера восстановлена');button.blur();};
 const down=e=>{
  if(e.button!==1||!dev.enabled||scene.inBag||state.menuOpen||state.touchEnabled)return;
  e.preventDefault();e.stopPropagation();dev.dragging=true;dev.x=e.clientX;dev.y=e.clientY;canvas.classList.add('ashfall-dev-drag');
 };
 const move=e=>{
  if(!dev.dragging)return;if(!(e.buttons&4)||!dev.enabled||scene.inBag||state.menuOpen){stop();return;}
  e.preventDefault();dragVolumeDevCamera(dev,e.clientX-dev.x,e.clientY-dev.y,Math.PI/4+state.cutaway*Math.PI/12);dev.x=e.clientX;dev.y=e.clientY;
 };
 const up=e=>{if(e.button===1)stop();};
 const aux=e=>{if(dev.enabled&&e.button===1)e.preventDefault();};
 button.addEventListener('click',toggle);canvas.addEventListener('pointerdown',down,true);canvas.addEventListener('auxclick',aux);window.addEventListener('pointermove',move,{passive:false});window.addEventListener('pointerup',up);window.addEventListener('pointercancel',stop);window.addEventListener('blur',stop);
 scene.events.once('shutdown',()=>{stop();button.remove();canvas.removeEventListener('pointerdown',down,true);canvas.removeEventListener('auxclick',aux);window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',stop);window.removeEventListener('blur',stop);});
}
