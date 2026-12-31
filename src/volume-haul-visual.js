import {vadd,vsub,vscale,vnorm,vlength,vdot,volumeDepth} from '../shared/simulation/planet-volume.js';
import {volumeDistanceToFootprint} from '../shared/simulation/volume-grid.js';
import {volumeHaulUnlocked} from '../shared/simulation/volume-haul-match.js';
import {volumeHaulPosition,VOLUME_HAUL_RAW,VOLUME_HAUL_CAPACITY} from '../shared/simulation/volume-haul-line.js';
import {MATERIALS} from '../shared/simulation/materials.js';
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const rgb=n=>[(n>>16&255)/255,(n>>8&255)/255,(n&255)/255];
const colors=[0x4d5358,0x89918c,0x636e6e,0xabb0a0,0x38414b,0x626d69].map(rgb);
function quad(out,a,b,c,d,color){for(const p of [a,b,c,a,c,d])out.push(...p,...color);}
function box(out,a,b,width,height,color=colors){
 const d=vsub(b,a),len=vlength(d);if(len<.08)return;const u=vscale(d,1/len),radial=vnorm(a),v=vnorm(cross(u,Math.abs(vdot(u,radial))>.9?(Math.abs(u[0])<.8?[1,0,0]:[0,1,0]):radial)),w=vnorm(cross(v,u));
 const p=(end,x,y)=>vadd(end,vadd(vscale(v,x*width),vscale(w,y*height)));
 const q=[p(a,-1,-1),p(a,1,-1),p(a,1,1),p(a,-1,1),p(b,-1,-1),p(b,1,-1),p(b,1,1),p(b,-1,1)];
 for(const [i,face] of [[0,[0,1,5,4]],[1,[1,2,6,5]],[2,[2,3,7,6]],[3,[3,0,4,7]],[4,[0,3,2,1]],[5,[4,5,6,7]]])quad(out,...face.map(n=>q[n]),color[i]);
}
const amber=[0x866344,0xe7b77a,0xb88b57,0xffd19b,0x6a4838,0x9b704d].map(rgb);
const mesh=(vertices)=>({vertices:new Float32Array(vertices),opacity:1});
export function volumeHaulCableMesh(points){const out=[];for(let i=1;i<points.length;i++){box(out,points[i-1],points[i],1.2,1.2);if(i%3===0){const p=points[i],q=vadd(p,vscale(vnorm(p),4));box(out,p,q,1.8,1.8,amber);}}return mesh(out);}
export function volumeHaulCapsuleMesh(point,loaded){const up=vnorm(point),out=[],bottom=vadd(point,vscale(up,-6)),top=vadd(point,vscale(up,4));box(out,bottom,top,5.8,5.8);box(out,bottom,vadd(bottom,vscale(up,2)),6.1,6.1,amber);box(out,top,vadd(top,vscale(up,1.6)),4,4,amber);if(loaded)box(out,vadd(top,vscale(up,1.6)),vadd(top,vscale(up,3)),2,2,amber);return mesh(out);}
const near=(p,q,r=45)=>q&&vlength(vsub(p,q))<=r;
const reason={ 'rock-in-cable-path':'Путь перекрыт породой','line-too-long':'Кабель закончился','discontinuous-player-path':'Кабель протянулся слишком далеко за шаг','shaft-head-distance':'Лебёдка должна стоять в 14–120 м от оголовка','invalid-landing':'Нижняя точка должна быть на глубине 70–650 м'};
const modes={trace:'Прокладка кабеля',upper:'На верхней площадке',down:'Спуск',lower:'На нижней площадке',up:'Подъём'};
export function attachVolumeHaulVisual(scene,state){
 const panel=document.createElement('section');panel.id='volume-haul-panel';panel.className='volume-haul-panel';panel.hidden=true;panel.innerHTML='<header>ШАХТНАЯ ЛЕБЁДКА <span data-haul-status></span></header><div data-haul-details></div><div class="haul-actions"><button data-haul-action="place">Установить лебёдку</button><button data-haul-action="begin">Проложить кабель</button><button data-haul-action="finish">Закрепить кабель</button><button data-haul-action="finish-shaft" title="Проверка настоящего свободного ствола над нижней площадкой; лебёдка должна стоять рядом, не над отверстием">Прямой ствол</button><button data-haul-action="cancel">Смотать</button><button data-haul-action="call">Вызвать капсулу</button><button data-haul-action="send">Отправить наверх</button></div><div data-haul-load><select aria-label="Сырьё">'+VOLUME_HAUL_RAW.map(k=>'<option value="'+k+'">'+MATERIALS[k].name+'</option>').join('')+'</select><button data-haul-action="load">Загрузить</button><button data-haul-action="unload">Забрать</button></div>';
 document.getElementById('game')?.append(panel);if(!panel.isConnected)document.body.append(panel);
 let stationId=null,oldKey='',cable=null,route=null,distance=0,last=0,mode=null;
 const act=(action)=>{if(action==='place'){scene.select('freight',true);return;}const resource=panel.querySelector('select').value;state.dispatch?.('volume-haul',{action,...(action==='begin'?{stationId}:{}),...(['load','unload'].includes(action)?{resource,quantity:8}:{})});};
 for(const b of panel.querySelectorAll('button'))b.onclick=()=>{act(b.dataset.haulAction);b.blur();};
 const show=(action,yes)=>{panel.querySelector('[data-haul-action="'+action+'"]').hidden=!yes;};
 const text=(node,value)=>{if(node.textContent!==value)node.textContent=value;};
 const refresh=()=>{
  const h=scene.snapshot?.volumeHaul,unlocked=volumeHaulUnlocked(scene.snapshot?.research?.volume),p=state.actor.position,point=vadd(p,vscale(vnorm(p),15)),station=scene.units.find(u=>u.kind==='freight'&&u.hp>0),own=h?.owner===state.session?.playerId;
  const abandoned=h?.mode==='trace'&&!scene.snapshot?.players?.[h.owner]?.connected;
  const nearStation=station&&volumeDistanceToFootprint(p,station,state.world.radius)<=42,upper=h?.points?.[0],lower=h?.points?.at(-1),atUpper=near(point,upper),atLower=h?.mode!=='trace'&&near(point,lower),deep=volumeDepth(state.world,p),atTrace=own&&h?.mode==='trace';
  panel.hidden=!unlocked||scene.inBag||state.menuOpen||(!h&&!nearStation&&Boolean(station))||(!h&&!station&&deep>24)||Boolean(h&&!atTrace&&!atUpper&&!atLower&&!nearStation);
  if(panel.hidden)return;stationId=station?.id??null;
  const cargo=VOLUME_HAUL_RAW.reduce((n,k)=>n+(h?.cargo?.[k]??0),0),buffer=VOLUME_HAUL_RAW.reduce((n,k)=>n+(h?.upperBuffer?.[k]??0),0);
  text(panel.querySelector('[data-haul-status]'),h?(h.powered?'● ПИТАНИЕ':'○ НЕТ ПИТАНИЯ'):'1 ЛИНИЯ');
  text(panel.querySelector('[data-haul-details]'),h?((reason[h.reason]&&h.mode==='trace'?reason[h.reason]+' · вернись к концу кабеля':reason[h.reason])??((h.routeType==='shaft'?'Ствол · ':'')+modes[h.mode]+' · '+Math.round(h.length)+' м · груз '+cargo+'/'+VOLUME_HAUL_CAPACITY+' · буфер '+buffer+'/8')):station?'Подойди к месту прокладки. Кабель повторит пройденный путь.':'Одна временная линия после первой шахты. Поставь возле входа.');
  show('place',!station&&deep<24);show('begin',!h&&nearStation);show('finish',atTrace&&deep>=70&&deep<=650&&!h.blocked);show('finish-shaft',atTrace&&deep>=70&&deep<=650);show('cancel',atTrace||Boolean(abandoned&&atUpper)||Boolean(h&&atUpper&&h.mode==='upper'&&cargo===0));show('call',Boolean(h&&h.mode==='upper'&&(atUpper||atLower)&&cargo===0));show('send',Boolean(h&&h.mode==='lower'&&atLower));panel.querySelector('[data-haul-load]').hidden=!(h?.mode==='lower'&&atLower);
 };
 state.collectVolumeHaul=()=>{
  refresh();const h=scene.snapshot?.volumeHaul;if(!h?.points?.length){oldKey='';cable=null;route=null;return [];}
  const points=h.mode==='trace'&&h.tip&&vlength(vsub(h.points.at(-1),h.tip))>.1?[...h.points,h.tip]:h.points,key=JSON.stringify(points);if(key!==oldKey){oldKey=key;cable=volumeHaulCableMesh(points);const cumulative=[0];for(let i=1;i<points.length;i++)cumulative.push(cumulative.at(-1)+vlength(vsub(points[i],points[i-1])));route={ok:true,points,cumulative,length:cumulative.at(-1),lower:points.at(-1)};}
  const out=[];if(cable?.vertices.length)out.push(cable);
  if(h.position&&route?.length){const now=performance.now(),dt=Math.max(0,Math.min(100,now-last));last=now;if(mode!==h.mode||Math.abs(h.distance-distance)>15){distance=h.distance;mode=h.mode;}else distance+=(h.distance-distance)*(1-Math.exp(-dt/65));const at=volumeHaulPosition(route,distance);out.push(volumeHaulCapsuleMesh(at,Object.values(h.cargo).some(n=>n>0)));}
  return out;
 };
 scene.events.once('shutdown',()=>panel.remove());
}
