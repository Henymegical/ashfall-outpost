import {resources} from '../shared/simulation/inventory.js';
import {campaignCargoCapacity,orbitalStorageCapacity,ORBITAL_MODULES,ORBITAL_MEDICAL_COST,ORBITAL_HEAL,campaignTraveler,campaignRiftArchiveStatus} from '../shared/simulation/volume-campaign.js';

// A compact playable staging deck in logical pixels, separate from both
// planetary actors. Collision uses the walkable deck rather than the artwork.
const WALK=[{x:36,y:88,w:102,h:86},{x:118,y:111,w:222,h:48},{x:175,y:49,w:110,h:112},{x:320,y:82,w:94,h:97},{x:176,y:144,w:108,h:80}],R=5;
const BASE_TERMINALS=[{id:'dock',x:76,y:123,name:'ШЛЮЗ'},{id:'cargo',x:230,y:76,name:'СКЛАД'},{id:'nav',x:371,y:123,name:'НАВИГАЦИЯ'},{id:'engineering',x:230,y:203,name:'ИНЖЕНЕРИЯ'}];
// Each paid module adds the same walkable floor to the rendered deck and the
// collision graph. The wing exits overlap the original deck by >2 walker radii.
const WINGS={
 warehouse:{floor:{x:175,y:16,w:110,h:56},terminal:{id:'warehouse',x:230,y:36,name:'ХРАНИЛИЩЕ'},furniture:[{x:182,y:25,w:15,h:13},{x:263,y:25,w:15,h:13}]},
 carrier:{floor:{x:36,y:18,w:102,h:94},terminal:{id:'carrier',x:76,y:48,name:'ГРУЗОВАЯ ПАЛУБА'},furniture:[{x:43,y:65,w:17,h:19},{x:114,y:65,w:17,h:19}]},
 medical:{floor:{x:266,y:161,w:148,h:63},terminal:{id:'medical',x:360,y:199,name:'МЕДОТСЕК'},furniture:[{x:390,y:181,w:14,h:31}]},
};
export const ORBITAL_TERMINALS=Object.freeze([...BASE_TERMINALS,...Object.entries(WINGS).map(([requires,w])=>({...w.terminal,requires}))]);
export const createOrbitalWalker=()=>({x:58,y:138,facing:1,moving:false});
const BASE_FURNITURE=[{x:181,y:103,w:12,h:10},{x:267,y:103,w:12,h:10},{x:181,y:143,w:12,h:10},{x:267,y:143,w:12,h:10}];
const layoutCache=new Map();
export function orbitalDeckLayout(built=true,modules={}){
 const active=Object.keys(WINGS).filter(k=>built&&modules?.[k]===true),key=(built?'deck:':'capsule:')+active.join(':');
 if(!layoutCache.has(key)){
  const terminals=ORBITAL_TERMINALS.filter(t=>built?(!t.requires||active.includes(t.requires)):t.id==='dock');
  const floor=[...(built?WALK:WALK.slice(0,1)),...active.map(k=>WINGS[k].floor)];
  const furniture=[...(built?BASE_FURNITURE:[]),...active.flatMap(k=>WINGS[k].furniture),...terminals.map(t=>({x:t.x-13,y:t.y-11,w:26,h:12}))];
  layoutCache.set(key,{floor,furniture,terminals,active});
 }
 return layoutCache.get(key);
}
export function orbitalPointWalkable(x,y,built=true,modules={}){
 const {floor,furniture}=orbitalDeckLayout(built,modules);
 return floor.some(r=>x>=r.x+R&&x<=r.x+r.w-R&&y>=r.y+R&&y<=r.y+r.h-R)&&!furniture.some(r=>x>=r.x-R&&x<=r.x+r.w+R&&y>=r.y-R&&y<=r.y+r.h+R);
}
const inFloor=orbitalPointWalkable;
export function stepOrbitalWalker(p,x,y,dt,built=true,modules={}){
 const norm=Math.max(1,Math.hypot(x,y)),d=82*Math.max(0,Math.min(50,dt||0))/1000,dx=x/norm*d,dy=y/norm*d;
 const oldX=p.x,oldY=p.y;if(inFloor(p.x+dx,p.y,built,modules))p.x+=dx;if(inFloor(p.x,p.y+dy,built,modules))p.y+=dy;if(x)p.facing=Math.sign(x);p.moving=p.x!==oldX||p.y!==oldY;return p;
}
// Accessible click-to-walk also follows the actual deck collision grid.
export function orbitalWalkRoute(p,target,built=true,modules={}){
 const size=4,width=112,height=61,index=(x,y)=>y*width+x,coord=i=>({x:(i%width)*size,y:Math.floor(i/width)*size});
 const closest=(point)=>{let best=-1,dist=Infinity;const x=Math.round(point.x/size),y=Math.round(point.y/size);for(let dy=-6;dy<=6;dy++)for(let dx=-6;dx<=6;dx++){const a=x+dx,b=y+dy;if(a<0||b<0||a>=width||b>=height||!inFloor(a*size,b*size,built,modules))continue;const d=Math.hypot(a*size-point.x,b*size-point.y);if(d<dist){dist=d;best=index(a,b);}}return best;};
 const start=closest(p),goal=closest(target);if(start<0||goal<0)return [];
 const prev=new Int32Array(width*height);prev.fill(-2);prev[start]=-1;const queue=[start];let i=0;
 while(i<queue.length){const cur=queue[i++];if(cur===goal)break;const x=cur%width,y=Math.floor(cur/width);for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const a=x+dx,b=y+dy,n=index(a,b);if(a<0||b<0||a>=width||b>=height||prev[n]!==-2||!inFloor(a*size,b*size,built,modules))continue;prev[n]=cur;queue.push(n);}}
 if(prev[goal]===-2)return [];const path=[];for(let n=goal;n!==-1;n=prev[n])path.push(coord(n));return path.reverse();
}
export function stepOrbitalRoute(p,route,dt,built=true,modules={}){while(route.length&&Math.hypot(route[0].x-p.x,route[0].y-p.y)<.001)route.shift();if(!route.length){p.moving=false;return;};const q=route[0],x=q.x-p.x,y=q.y-p.y,d=Math.hypot(x,y),max=82*Math.max(0,Math.min(50,dt||0))/1000,factor=Math.min(1,d/Math.max(.0001,max));stepOrbitalWalker(p,x/d*factor,y/d*factor,dt,built,modules);}
export function orbitalTerminalNear(p,built=true,modules={}){
 let nearest=null,distance=26;
 for(const t of orbitalDeckLayout(built,modules).terminals){
  // Extension controls require standing inside their actual new room, not
  // merely within reach through an original deck wall.
  if(t.requires){
   const f=WINGS[t.requires].floor;
   if(p.x<f.x+R||p.x>f.x+f.w-R||p.y<f.y+R||p.y>f.y+f.h-R)continue;
  }
  const d=Math.hypot(t.x-p.x,t.y-p.y);if(d<=distance){nearest=t.id;distance=d;}
 }
 return nearest;
}
export function orbitalStationActionAllowed(phase,terminal,action,built=true,modules={}){
 if(!built)return terminal==='dock'&&phase==='arriving'&&['deploy','return'].includes(action);
 if(terminal==='dock')return action==='dock'&&phase==='arriving'||action==='return';
 if(terminal==='cargo'||terminal==='warehouse'&&modules?.warehouse===true||terminal==='carrier'&&modules?.carrier===true)return phase==='docked'&&['deposit','withdraw'].includes(action);
 if(terminal==='engineering')return phase==='docked'&&['upgrade-warehouse','upgrade-carrier','upgrade-medical'].includes(action);
 if(terminal==='medical')return modules?.medical===true&&phase==='docked'&&action==='medical';
 if(terminal==='nav')return phase==='docked'&&['clear','archive'].includes(action)||phase==='cleared'&&['reopen','arrive'].includes(action);
 return false;
}
const total=bag=>Object.values(bag??{}).reduce((a,b)=>a+b,0);
const worldName=k=>k==='rift'?'Разлом':'Базовый мир';
const fmt=bag=>Object.entries(bag??{}).map(([k,n])=>`${resources[k]??k} ${n}`).join(' · ')||'Пусто';
const clamp=x=>Math.max(0,Math.min(1,x));
function drawHull(ctx,built=true,modules={}){
 ctx.clearRect(0,0,448,242);ctx.imageSmoothingEnabled=false;
 const rect=(x,y,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(Math.round(x),Math.round(y),w,h);};
 // The dark hull, raised plating, windows and warm terminal lights use the
 // same muted palette as the surface terminal; no floating rectangular glow.
 for(const r of orbitalDeckLayout(built,modules).floor){rect(r.x-8,r.y-8,r.w+16,r.h+16,'#101923');rect(r.x-5,r.y-5,r.w+10,r.h+10,'#506169');rect(r.x-3,r.y-3,r.w+6,r.h+6,'#263944');}
 for(const r of orbitalDeckLayout(built,modules).floor){rect(r.x,r.y,r.w,r.h,'#34434a');ctx.save();ctx.beginPath();ctx.rect(r.x,r.y,r.w,r.h);ctx.clip();for(let x=Math.floor(r.x/12)*12;x<r.x+r.w;x+=12)for(let y=Math.floor(r.y/12)*12;y<r.y+r.h;y+=12){rect(x,y,11,11,(x+y)%24?'#394a51':'#35444c');rect(x,y,11,1,'#4c6066');}ctx.restore();}
 if(!built){
  rect(43,81,84,4,'#7b9da0');rect(53,94,7,3,'#d7e1d8');
  rect(111,102,18,14,'#18252e');rect(113,104,14,10,'#b69c7b');rect(116,107,8,2,'#d7ad78');
  ctx.fillStyle='#b0c1bb';ctx.font='7px monospace';ctx.textAlign='left';ctx.fillText('КАПСУЛА · МОДУЛЬ В ОТСЕКЕ',36,78);
  return;
 }
 // Small exterior struts, hatches and deck markings.
 for(const [x,y,w] of [[43,modules?.carrier?11:81,84],[181,modules?.warehouse?9:42,98],[326,75,82]]){rect(x,y,w,4,'#7b9da0');rect(x+3,y+1,w-6,1,'#b3c9c4');}
 for(const x of [138,305]){rect(x,116,3,37,'#d7ad78');for(let y=119;y<152;y+=8)rect(x+3,y,3,3,'#b08260');}
 for(const [x,y] of [[53,94],[115,94],[191,55],[268,55],[328,88],[401,88]]){rect(x,y,7,3,'#8baaab');rect(x+1,y+1,5,1,'#d7e1d8');}
 // Cargo lockers do not obstruct the marked aisle.
 for(const [x,y] of [[181,103],[267,103],[181,143],[267,143]]){rect(x,y,12,10,'#192a32');rect(x+1,y+1,10,7,'#8c7865');rect(x+2,y+2,8,2,'#b69c7b');rect(x+5,y+5,2,2,'#d6b38d');}
 // The installed rooms contain equipment; the gaps between lockers and
 // beds are the same aisles used by orbitalPointWalkable.
 for(const k of orbitalDeckLayout(built,modules).active){
  for(const r of WINGS[k].furniture){rect(r.x,r.y,r.w,r.h,'#192a32');rect(r.x+1,r.y+1,r.w-2,r.h-2,k==='medical'?'#9cad9d':'#827965');rect(r.x+2,r.y+2,r.w-4,3,k==='medical'?'#c7ddd5':'#b69c7b');}
  if(k==='medical'){rect(393,183,8,7,'#c7ddd5');rect(393,193,8,16,'#577c79');rect(331,213,8,4,'#c7ddd5');rect(334,210,2,10,'#c7ddd5');}
  if(k==='carrier'){for(let x=64;x<=102;x+=8)rect(x,87,5,2,'#b08260');}
  if(k==='warehouse'){for(let x=200;x<=254;x+=8)rect(x,59,5,2,'#b08260');}
 }
 }
function drawDeck(ctx,hull,p,phase,t,built=true,modules={}){
 ctx.clearRect(0,0,448,242);ctx.imageSmoothingEnabled=false;if(hull)ctx.drawImage(hull,0,0);
 const rect=(x,y,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(Math.round(x),Math.round(y),w,h);};
 for(const term of orbitalDeckLayout(built,modules).terminals){const hot=orbitalTerminalNear(p,built,modules)===term.id,ready=term.id==='dock'?phase!=='arriving':term.id==='nav'?phase==='cleared':phase!=='arriving';const color=ready?'#9ccaae':'#dcb37c';rect(term.x-13,term.y-11,26,12,'#17242f');rect(term.x-12,term.y-10,24,9,'#5e7376');rect(term.x-10,term.y-9,20,6,'#28414b');rect(term.x-8,term.y-8,16,2,color);if(hot){rect(term.x-14,term.y+2,28,2,color);rect(term.x-2,term.y-16,4,3,color);}ctx.fillStyle=hot?'#f0d7b6':'#b0c1bb';ctx.font='7px monospace';ctx.textAlign='center';ctx.fillText(built?term.name:'МОДУЛЬ',term.x,term.y-19);}
 const x=Math.round(p.x),y=Math.round(p.y),leg=p.moving?Math.floor(t/110)%2:0;
 rect(x-6,y+5,12,3,'#18252e');rect(x-5,y-9,10,10,'#17212b');rect(x-4,y-8,8,4,'#e1c4a0');rect(x-3,y-4,6,6,'#5e7d80');rect(x+(p.facing>0?1:-4),y-6,3,2,'#263a46');rect(x-4,y+1,3,4+leg,'#26323c');rect(x+1,y+1,3,5-leg,'#26323c');rect(x-6,y-2,2,3,'#b38b72');rect(x+4,y-2,2,3,'#b38b72');
}
export function attachOrbitalStation(scene,state,{onAction,onArrival}){
 const panel=document.createElement('section');panel.id='volume-orbital-station';panel.hidden=true;panel.innerHTML='<header><strong>ОРБИТАЛЬНЫЙ УЗЕЛ <span>01</span></strong><small data-route></small></header><div class="orbital-station-frame"><canvas width="448" height="242" aria-label="Палуба орбитальной станции"></canvas><aside><strong data-station-terminal></strong><p data-station-hint></p><div data-station-stock></div><div class="orbital-station-actions"><button data-action="deploy">Развернуть стартовый модуль</button><button data-action="dock">Стыковка</button><button data-action="return">Вернуться на исходную планету</button><div data-cargo-controls><select aria-label="Ресурс"></select><input aria-label="Количество" type="number" min="1" max="8" value="1"><button data-action="deposit">В склад</button><button data-action="withdraw">В грузовой отсек</button></div><button data-action="upgrade-warehouse"></button><button data-action="upgrade-carrier"></button><button data-action="upgrade-medical"></button><button data-action="medical"></button><button data-action="archive">Передать данные Разлома</button><button data-action="clear">Проверить груз и маршрут</button><button data-action="reopen">Вернуться к погрузке</button><button data-action="arrive">Продолжить перелёт</button></div><p data-station-feedback role="status"></p></aside></div><footer><small>WASD / стрелки / клик — перемещение · E — работа у терминала</small><div class="orbital-movement"><button data-move="left">←</button><button data-move="up">↑</button><button data-move="down">↓</button><button data-move="right">→</button></div></footer>';
 document.body.append(panel);const canvas=panel.querySelector('canvas'),ctx=canvas.getContext('2d'),hull=document.createElement('canvas');hull.width=448;hull.height=242;const hullContext=hull.getContext('2d');if(hullContext)drawHull(hullContext);const select=panel.querySelector('select'),quantity=panel.querySelector('input'),held=new Set();let campaign=null,walker=createOrbitalWalker(),route=[],last=0,raf=0,oldUI='',oldFrame='',oldHull='',finishing=false;
 const text=(q,s)=>{const e=panel.querySelector(q);if(e.textContent!==s)e.textContent=s;};
 const feedback=s=>text('[data-station-feedback]',s);
 function refresh(){if(!campaign?.transit)return;const t=campaign.transit,s=campaign.station,built=s.built!==false,terminal=orbitalTerminalNear(walker,built,s.modules),archive=campaignRiftArchiveStatus(campaign),signature=[campaign.serial,terminal].join(':');if(signature===oldUI)return;oldUI=signature;
  text('[data-route]',built?`${worldName(t.from)} → ${worldName(t.to)} · визит ${s.visits}`:'Первый вывод модуля · станция не развернута');text('[data-station-terminal]',terminal==='dock'?'ШЛЮЗ':terminal==='cargo'?'ГРУЗОВОЙ МОДУЛЬ':terminal==='nav'?'НАВИГАЦИЯ':terminal==='engineering'?'ИНЖЕНЕРНЫЙ МОДУЛЬ':terminal==='warehouse'?'РАСШИРЕННЫЙ СКЛАД':terminal==='carrier'?'ГРУЗОВАЯ ПАЛУБА':terminal==='medical'?'МЕДИЦИНСКИЙ МОДУЛЬ':'ПАЛУБА СТАНЦИИ');
  text('[data-station-hint]',!built?'Стартовый модуль собран на базовом мире и доставлен в капсуле. Разверни его здесь, либо вернись с комплектом.':terminal==='dock'?(t.phase==='arriving'?'Подтверди прибытие к шлюзу.':'Можно вернуться на исходную планету с оставшимся грузом.'):['cargo','warehouse','carrier'].includes(terminal)?(t.phase==='docked'?'Переложи груз между отсеком и общим складом. Склад останется на станции.':'Сначала состыкуйся или отмени проверку маршрута у навигации.'):terminal==='nav'?(t.phase==='docked'?(archive.pending?'Можно передать собранные данные Разлома в архив, затем продолжить перелёт.':'После проверки можно продолжить путь к планете.'):t.phase==='cleared'?'Путь открыт. Продолжи перелёт или вернись к погрузке.':'Сначала подтверди стыковку.'):terminal==='engineering'?'Необязательные улучшения станции оплачиваются из её склада.':terminal==='medical'?'Медицинский отсек лечит экипаж за материалы со склада.':'Подойди к подписанному терминалу.');
  const person=campaignTraveler(campaign);text('[data-station-stock]',`Здоровье экипажа ${Math.ceil(person.health)}/100 · Костюм ${person.gear.suit} · Инструмент ${person.gear.cutter}\nОтсек ${total(t.cargo)}/${campaignCargoCapacity(campaign)}: ${fmt(t.cargo)}\nСклад ${total(s.storage)}/${orbitalStorageCapacity(s)}: ${fmt(s.storage)}\nАрхив Разлома: ${archive.survey?'5/5':'—'} · нижняя галерея ${archive.lower?'получена':'—'}`);
  quantity.max=campaignCargoCapacity(campaign);
  for(const [module,spec] of Object.entries(ORBITAL_MODULES)){const b=panel.querySelector('[data-action="upgrade-'+module+'"]'),installed=s.modules?.[module],prereq=spec.requires&&!s.modules?.[spec.requires];b.textContent=spec.name+(installed?' · ГОТОВО':prereq?' · Сначала склад':' · '+fmt(spec.cost));b.disabled=Boolean(installed||prereq||Object.entries(spec.cost).some(([k,n])=>(s.storage[k]??0)<n));}
  const upload=panel.querySelector('[data-action="archive"]');upload.textContent=archive.pending?'Передать данные Разлома':archive.survey?'Архив Разлома получен':'Нет данных обследования';upload.disabled=!archive.pending;
  const treatment=panel.querySelector('[data-action="medical"]');treatment.textContent=`Лечение до +${ORBITAL_HEAL} · ${fmt(ORBITAL_MEDICAL_COST)}`;treatment.disabled=!s.modules?.medical||person.health>=100||Object.entries(ORBITAL_MEDICAL_COST).some(([k,n])=>(s.storage[k]??0)<n);
  const available=[...new Set([...Object.keys(t.cargo),...Object.keys(s.storage)])],selected=select.value;select.replaceChildren(...available.map(k=>{const o=document.createElement('option');o.value=k;o.textContent=resources[k]??k;return o;}));if(available.includes(selected))select.value=selected;
  panel.querySelector('[data-cargo-controls]').hidden=!['cargo','warehouse','carrier'].includes(terminal)||t.phase!=='docked'||!available.length;
  for(const b of panel.querySelectorAll('button[data-action]'))b.hidden=!orbitalStationActionAllowed(t.phase,terminal,b.dataset.action,built,s.modules);
 }
 function action(name){if(finishing||!campaign?.transit||!orbitalStationActionAllowed(campaign.transit.phase,orbitalTerminalNear(walker,campaign.station.built!==false,campaign.station.modules),name,campaign.station.built!==false,campaign.station.modules))return;
  const fields=['deposit','withdraw'].includes(name)?{resource:select.value,quantity:Number(quantity.value)}:name.startsWith('upgrade-')?{module:name.slice(8)}:{};let result;try{result=onAction(campaign.serial,name.startsWith('upgrade-')?'upgrade':name,fields);}catch{feedback('Не удалось сохранить действие. Груз не изменён.');return;}if(result?.error){feedback(({ 'insufficient-cargo':'Недостаточно выбранного ресурса','cargo-limit':'Нет свободного места','stale-transit':'Состояние изменилось в другом окне — перезагрузи игру','wrong-phase':'Действие сейчас недоступно','invalid-cargo':'Укажи целое количество','already-healthy':'Экипаж здоров','missing-module':'Сначала установи модуль','traveler-incapacitated':'Экспедиция не может продолжить путь','no-survey':'Сначала заверши местное обследование Разлома','already-archived':'Эти данные уже в архиве' })[result.error]??'Действие не выполнено');return;}
  campaign=result.campaign;feedback('');if(!campaign.transit){finishing=true;held.clear();panel.classList.add('orbital-leaving');text('[data-route]',`Перелёт · ${worldName(campaign.active)}`);text('[data-station-hint]','Покидаем орбитальный узел…');window.setTimeout(()=>onArrival(campaign),1100);return;}refresh();
 }
 const moveKey=k=>({a:'left',ф:'left',arrowleft:'left',d:'right',в:'right',arrowright:'right',w:'up',ц:'up',arrowup:'up',s:'down',ы:'down',arrowdown:'down'})[k.toLowerCase()];
 const keyDown=e=>{if(!campaign?.transit&&!finishing)return;if(!panel.classList.contains('orbital-visible')){e.preventDefault();e.stopImmediatePropagation();return;}if(['INPUT','SELECT'].includes(e.target?.tagName)){e.stopPropagation();return;}if(e.key==='Tab')return;e.preventDefault();e.stopImmediatePropagation();const k=moveKey(e.key);if(k){route=[];held.add(k);}else if(!e.repeat&&['e','у','Enter'].includes(e.key)){const terminal=orbitalTerminalNear(walker,campaign.station.built!==false,campaign.station.modules),phase=campaign?.transit?.phase;if(terminal==='dock'&&phase==='arriving')action(campaign.station.built===false?'deploy':'dock');else if(terminal==='nav'&&phase==='docked')action('clear');else if(terminal==='nav'&&phase==='cleared')action('arrive');else if(['cargo','warehouse','carrier'].includes(terminal))feedback('Выбери ресурс и количество.');else if(terminal==='engineering')feedback('Выбери доступное улучшение.');else if(terminal==='medical')feedback('Лечение доступно в медицинском отсеке.');}};
 const keyUp=e=>{if(!campaign?.transit&&!finishing)return;if(e.key==='Tab')return;e.stopImmediatePropagation();const k=moveKey(e.key);if(k)held.delete(k);};
 const clear=()=>held.clear();window.addEventListener('keydown',keyDown,true);window.addEventListener('keyup',keyUp,true);window.addEventListener('blur',clear);
 for(const b of panel.querySelectorAll('[data-action]'))b.onclick=()=>{action(b.dataset.action);b.blur();};for(const b of panel.querySelectorAll('[data-move]')){b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture?.(e.pointerId);route=[];held.add(b.dataset.move);};b.onpointerup=b.onpointercancel=b.onlostpointercapture=()=>held.delete(b.dataset.move);}
 canvas.onpointerdown=e=>{if(finishing||!panel.classList.contains('orbital-visible'))return;const b=canvas.getBoundingClientRect();held.clear();route=orbitalWalkRoute(walker,{x:(e.clientX-b.left)*448/b.width,y:(e.clientY-b.top)*242/b.height},campaign.station.built!==false,campaign.station.modules);};
 function frame(t){if(!campaign)return;const dt=last?Math.min(50,t-last):16;last=t;const built=campaign.station.built!==false,modules=campaign.station.modules,hullKey=JSON.stringify([built,campaign.station.modules]);if(hullKey!==oldHull){oldHull=hullKey;if(hullContext)drawHull(hullContext,built,campaign.station.modules);oldFrame='';}if(panel.classList.contains('orbital-visible')&&!finishing){if(route.length)stepOrbitalRoute(walker,route,dt,built,modules);else stepOrbitalWalker(walker,Number(held.has('right'))-Number(held.has('left')),Number(held.has('down'))-Number(held.has('up')),dt,built,modules);}const phase=campaign.transit?.phase??'cleared',key=[Math.round(walker.x),Math.round(walker.y),walker.facing,walker.moving?Math.floor(t/110)%2:0,phase,orbitalTerminalNear(walker,built,modules)].join(':');if(ctx&&oldFrame!==key){oldFrame=key;drawDeck(ctx,hull,walker,phase,t,built,modules);}refresh();raf=requestAnimationFrame(frame);}
 state.updateCampaignTransitView=dt=>{if(!campaign)return 0;const view=state.campaignTransitView;view.amount=clamp(view.amount+Math.max(0,Math.min(250,dt||0))/2600);const t=view.amount*view.amount*(3-2*view.amount);panel.classList.toggle('orbital-visible',t>=.82);document.body.classList.toggle('volume-orbit-observing',t>.65);scene.game.canvas.style.opacity=t>.08?String(1-clamp((t-.08)/.54)):'';return t;};
 scene.events.once('shutdown',()=>{cancelAnimationFrame(raf);window.removeEventListener('keydown',keyDown,true);window.removeEventListener('keyup',keyUp,true);window.removeEventListener('blur',clear);panel.remove();document.body.classList.remove('volume-orbit-observing');scene.game.canvas.style.opacity='';});
 return {start(next,{resume=false}={}){if(campaign)return;campaign=next;walker=createOrbitalWalker();route=[];state.campaignTransitView={active:true,amount:resume?1:0};panel.hidden=false;panel.classList.toggle('orbital-visible',resume);refresh();raf=requestAnimationFrame(frame);}};
}

export function advanceOrbitalLanding(landing,dt){landing.amount=clamp(landing.amount-Math.max(0,Math.min(250,dt||0))/2400);return landing.amount*landing.amount*(3-2*landing.amount);}
// After an already committed arrival, descend over the destination's actual
// globe. The short presentation cannot create or debit cargo a second time.
export function attachOrbitalLanding(scene,state,{destination,onFinish}){
 const panel=document.createElement('section');panel.id='volume-orbital-landing';panel.innerHTML='<header><strong>ПОДХОД К ПЛАНЕТЕ</strong><small></small></header>';panel.querySelector('small').textContent=worldName(destination);document.body.append(panel);state.campaignLanding={active:true,amount:1};
 const block=e=>{if(state.campaignLanding.active){e.preventDefault();e.stopImmediatePropagation();}};window.addEventListener('keydown',block,true);window.addEventListener('keyup',block,true);
 const dispose=()=>{window.removeEventListener('keydown',block,true);window.removeEventListener('keyup',block,true);panel.remove();document.body.classList.remove('volume-orbit-observing');scene.game.canvas.style.opacity='';};
 state.updateCampaignLandingView=dt=>{const landing=state.campaignLanding;if(!landing.active)return 0;const t=advanceOrbitalLanding(landing,dt);panel.style.opacity=String(Math.min(1,t*3));document.body.classList.toggle('volume-orbit-observing',t>.65);scene.game.canvas.style.opacity=t>.08?String(1-clamp((t-.08)/.54)):'';if(landing.amount===0){landing.active=false;dispose();onFinish?.();}return t;};
 scene.events.once('shutdown',dispose);return state.campaignLanding;
}
