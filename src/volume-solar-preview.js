import {VOLUME_SOLAR_PERIOD_MS,solarClock,volumeStarDirection,volumeStarIllumination,volumeLocalSolarMinute} from '../shared/simulation/volume-star-light.js';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
// Renderer-only dev preview. The default always follows the server's
// persistent world clock. Scrubbing/rate controls never touch the match,
// save, production, heat, or another coop player's presentation clock.
export function createVolumeSolarPreview(){
 let synchronized=true,clock=0,rate=1,resumeRate=1;
 return {get clock(){return clock;},get rate(){return rate;},get synchronized(){return synchronized;},get phase(){return clock/VOLUME_SOLAR_PERIOD_MS;},
  advance(authoritative,dt=0){if(synchronized)clock=solarClock(authoritative);else clock=solarClock(clock+clamp(Number.isFinite(dt)?dt:0,0,500)*rate);return clock;},
  seek(fraction){if(!Number.isFinite(fraction))return clock;synchronized=false;clock=solarClock(Math.round(clamp(fraction,0,1)*VOLUME_SOLAR_PERIOD_MS));return clock;},
  setRate(value){if(!Number.isFinite(value))return rate;const next=clamp(value,0,8);if(next!==1||!synchronized)synchronized=false;rate=next;if(next>0)resumeRate=next;return rate;},
  togglePause(){return this.setRate(rate===0?resumeRate:0);},
  reset(authoritative){synchronized=true;rate=1;resumeRate=1;clock=solarClock(authoritative);return clock;}
 };
}
export function solarPreviewMinute(clock){return Math.floor(solarClock(clock)/(VOLUME_SOLAR_PERIOD_MS/1440));}
const minuteLabel=minute=>String(Math.floor(minute/60)).padStart(2,'0')+':'+String(minute%60).padStart(2,'0');
export function solarPreviewLabel(clock){return minuteLabel(solarPreviewMinute(clock));}
export function solarLocalTimeLabel(clock,point){const minute=volumeLocalSolarMinute(point,volumeStarDirection(clock));return minute===null?'полюс':minuteLabel(minute);}
export function solarElevationLabel(clock,point){const h=volumeStarIllumination(point,volumeStarDirection(clock)).horizon;return `${Math.round(Math.asin(clamp(h,-1,1))*180/Math.PI)}°`;}

export function attachVolumeSolarPreview(scene,state,dock){
 const controller=createVolumeSolarPreview(),panel=document.createElement('details');panel.id='volume-solar-preview';panel.className='panel';panel.innerHTML=`<summary title="Локальный тест освещения, не влияет на игру или кооп">Сутки DEV</summary><div class="volume-solar-fields"><strong>ТЕСТ ЗВЕЗДЫ</strong><label for="volume-solar-phase">Фаза вращения <output id="volume-solar-time">00:00</output></label><input id="volume-solar-phase" type="range" min="0" max="1439" step="1" value="0" aria-label="Фаза вращения планеты"><label for="volume-solar-rate">Скорость <output id="volume-solar-speed">1×</output></label><input id="volume-solar-rate" type="range" min="0" max="8" step="0.25" value="1" aria-label="Скорость визуальных суток"><div class="volume-solar-actions"><button type="button" id="volume-solar-pause">Пауза</button><button type="button" id="volume-solar-sync">Синхр. с миром</button></div><small id="volume-solar-status">Синхронизация с миром</small></div>`;
 dock.append(panel);state.solarPreview=controller;const summary=panel.querySelector('summary'),phase=panel.querySelector('#volume-solar-phase'),rate=panel.querySelector('#volume-solar-rate'),label=panel.querySelector('#volume-solar-time'),speed=panel.querySelector('#volume-solar-speed'),pause=panel.querySelector('#volume-solar-pause'),sync=panel.querySelector('#volume-solar-sync'),status=panel.querySelector('#volume-solar-status');let dragging=false,last=-Infinity;
 const render=(force=false)=>{const now=performance.now();if(!force&&now-last<180)return;last=now;summary.textContent=controller.synchronized?'Сутки DEV':'Сутки · DEV';panel.classList.toggle('solar-preview-active',!controller.synchronized);if(!panel.open&&!force)return;if(!dragging)phase.value=String(solarPreviewMinute(controller.clock));rate.value=String(controller.rate);label.value=solarPreviewLabel(controller.clock);speed.value=`${controller.rate.toLocaleString('ru-RU',{maximumFractionDigits:2})}×`;pause.textContent=controller.rate===0?'Продолжить':'Пауза';status.textContent=(controller.synchronized?'Синхр. с миром':'Только локальный просмотр')+' · звезда '+solarElevationLabel(controller.clock,state.actor.position)+'\nМестное солнечное время · '+solarLocalTimeLabel(controller.clock,state.actor.position);};
 phase.addEventListener('pointerdown',()=>{dragging=true;});for(const type of ['pointerup','pointercancel','change'])phase.addEventListener(type,()=>{dragging=false;render(true);});phase.addEventListener('input',()=>{controller.seek(Number(phase.value)/1440);render(true);});rate.addEventListener('input',()=>{controller.setRate(Number(rate.value));render(true);});pause.onclick=()=>{controller.togglePause();render(true);pause.blur();};sync.onclick=()=>{controller.reset(scene.snapshot?.solarClock??0);render(true);sync.blur();};panel.addEventListener('toggle',()=>render(true));
 // Range navigation must not become movement/zoom shortcuts in the game.
 for(const name of ['keydown','keyup','wheel','pointerdown','pointerup'])panel.addEventListener(name,e=>e.stopPropagation());
 scene.events.once('shutdown',()=>panel.remove());state.updateSolarPreviewUI=render;render(true);return controller;
}
