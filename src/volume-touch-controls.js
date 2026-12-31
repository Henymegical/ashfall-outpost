// A small input adapter: same authoritative actions as keyboard, not another game.
export function volumeTouchVector(dx,dy,radius=48){
 const length=Math.hypot(dx,dy);if(length<8)return {x:0,y:0};
 const scale=Math.min(1,radius/length)/radius;return {x:dx*scale,y:dy*scale};
}
// The existing fixed-input wire format accepts -1, 0, 1 per axis.
// The stick can be analog visually; quantizing once prevents prediction-only movement.
export function volumeTouchAxes(vector,threshold=.24){return {x:Math.abs(vector.x)>threshold?Math.sign(vector.x):0,y:Math.abs(vector.y)>threshold?Math.sign(vector.y):0};}
export function attachVolumeTouchControls(scene,state,dock){
 const button=document.createElement('button');button.type='button';button.id='touch-controls-toggle';button.className='panel';button.textContent='Сенсорное';button.title='Виртуальный джойстик и кнопки; можно включить на ПК';dock.prepend(button);
 const panel=document.createElement('div');panel.id='volume-touch-controls';panel.hidden=true;panel.setAttribute('aria-label','Сенсорное управление');
 const stick=document.createElement('div');stick.className='volume-touch-stick';stick.setAttribute('role','group');stick.setAttribute('aria-label','Джойстик движения');const knob=document.createElement('span');stick.append(knob);panel.append(stick);
 const actions=document.createElement('div');actions.className='volume-touch-actions';panel.append(actions);
 let active=null,enabled=false,previousBuildOpen=false;
 function reset(){active=null;state.touchMove={x:0,y:0};knob.style.transform='translate(-50%, -50%)';}
 function setEnabled(on){const kit=document.querySelector('#build-kit'),next=Boolean(on);if(next&&!enabled&&kit){previousBuildOpen=kit.open;kit.open=false;}else if(!next&&enabled&&kit)kit.open=previousBuildOpen;enabled=next;panel.hidden=!enabled;state.touchEnabled=enabled;button.setAttribute('aria-pressed',String(enabled));document.body.classList.toggle('volume-touch-mode',enabled);if(!enabled)reset();try{localStorage.setItem('ashfall-touch-controls',String(enabled));}catch{}}
 function move(e){const r=stick.getBoundingClientRect(),dx=e.clientX-r.left-r.width/2,dy=e.clientY-r.top-r.height/2,radius=Math.max(16,Math.min(r.width,r.height)*.32),v=volumeTouchVector(dx,dy,radius);state.touchMove=v;knob.style.transform=`translate(calc(-50% + ${v.x*radius}px),calc(-50% + ${v.y*radius}px))`;}
 stick.addEventListener('pointerdown',e=>{if(active!==null||scene.inBag||state.menuOpen)return;e.preventDefault();e.stopPropagation();active=e.pointerId;stick.setPointerCapture(e.pointerId);move(e);});
 stick.addEventListener('pointermove',e=>{if(e.pointerId===active)move(e);});
 for(const name of ['pointerup','pointercancel','lostpointercapture'])stick.addEventListener(name,e=>{if(e.pointerId===active)reset();});
 const invoke=key=>{const k=scene.keys[key];k?.emit('down',k,{repeat:false,target:null});};
 function add(label,title,fn){const b=document.createElement('button');b.type='button';b.textContent=label;b.title=title;b.setAttribute('aria-label',title);b.addEventListener('pointerdown',e=>e.stopPropagation());b.addEventListener('click',e=>{e.preventDefault();fn();b.blur();});actions.append(b);}
 const orbitPad=document.createElement('button');orbitPad.type='button';orbitPad.className='volume-touch-orbit';orbitPad.textContent='Кам.';orbitPad.setAttribute('aria-label','Перетащите для свободного вращения камеры');let orbitPointer=null,orbitX=0,orbitY=0;
 orbitPad.addEventListener('pointerdown',e=>{if(orbitPointer!==null||!state.beginTouchOrbit?.())return;e.preventDefault();e.stopPropagation();orbitPointer=e.pointerId;orbitX=e.clientX;orbitY=e.clientY;orbitPad.setPointerCapture(e.pointerId);});
 orbitPad.addEventListener('pointermove',e=>{if(e.pointerId!==orbitPointer)return;e.preventDefault();state.dragTouchOrbit?.(e.clientX-orbitX,e.clientY-orbitY);orbitX=e.clientX;orbitY=e.clientY;});
 const endOrbit=e=>{if(e.pointerId===orbitPointer){orbitPointer=null;state.endTouchOrbit?.();}};for(const name of ['pointerup','pointercancel','lostpointercapture'])orbitPad.addEventListener(name,endOrbit);actions.append(orbitPad);
 add('Q','Поворот камеры влево',()=>{if(!scene.inBag&&!state.menuOpen)state.orbit.turn(-1);});add('E','Поворот камеры вправо',()=>{if(!scene.inBag&&!state.menuOpen)state.orbit.turn(1);});
 add('−','Отдалить',()=>{if(!scene.inBag){if(state.levelMode)state.adjustBrush?.(1);else state.distance=Math.min(1150,state.distance+130);}});add('+','Приблизить',()=>{if(!scene.inBag){if(state.levelMode)state.adjustBrush?.(-1);else state.distance=Math.max(300,state.distance-130);}});
 add('F','Добыть выбранное',()=>invoke('F'));add('Y','Режим выравнивания грунта',()=>invoke('Y'));add('T','Открыть постройку',()=>invoke('T'));add('R','Повернуть постройку',()=>invoke('R'));add('X','Разобрать постройку',()=>invoke('X'));
 add('I','Инвентарь и строительство',()=>invoke('I'));add('↑','Прыжок',()=>invoke('SPACE'));add('H','Оружие',()=>invoke('H'));add('Esc','Отменить или закрыть',()=>invoke('ESC'));
 const clear=()=>reset();window.addEventListener('blur',clear);button.addEventListener('click',()=>{setEnabled(!enabled);button.blur();});
 const hit=()=>{if(enabled)scene.pointerInGame=true;};scene.input.on('pointerdown',hit);
 document.body.append(panel);let initial=matchMedia('(pointer:coarse)').matches;try{const saved=localStorage.getItem('ashfall-touch-controls');if(saved!==null)initial=saved==='true';}catch{}setEnabled(initial);
 scene.events.once('shutdown',()=>{reset();window.removeEventListener('blur',clear);scene.input.off('pointerdown',hit);panel.remove();button.remove();document.body.classList.remove('volume-touch-mode');});
}
