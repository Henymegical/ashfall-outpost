import {gameState} from './world.js';
import {volumeHaulGuidance,volumeHaulCargoOffer,volumeHaulFactoryGuidance} from './volume-haul-guidance.js';
import {caveSectionPreparing} from './volume-section-readiness.js';
import {volumeCargoRouteStatus,items} from '../shared/simulation/factory.js';
import {vadd,vsub,vscale,vnorm,vlength,vdot,volumeDepth} from '../shared/simulation/planet-volume.js';
import {volumeDistanceMemo} from '../shared/simulation/volume-spatial-memo.js';
import {volumeDistanceToFootprint} from '../shared/simulation/volume-grid.js';
import {volumeHaulUnlocked} from '../shared/simulation/volume-haul-match.js';
import {volumeFeederUnlocked,volumeHeadUnlocked} from '../shared/simulation/volume-programme.js';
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
// Only render the physical parts of a cable whose sampled positions lie
// in the actually exposed section. Never draw the whole historical path
// across a black cutaway pocket. The installed route and cargo stay intact.
export function volumeHaulCableSamples(points,step=12){
 const samples=[];
 for(let i=1;i<points.length;i++){const a=points[i-1],delta=vsub(points[i],a),n=Math.max(1,Math.ceil(vlength(delta)/step));for(let j=0;j<n;j++){const from=vadd(a,vscale(delta,j/n)),to=vadd(a,vscale(delta,(j+1)/n)),middle=vadd(a,vscale(delta,(j+.5)/n));samples.push({from,to,middle,key:i+':'+j});}}
 return samples;
}
export function volumeHaulCableVisibleSamples(samples,isVisible){const segments=[],keys=[];for(const {from,to,middle,key} of samples)if(isVisible(middle)&&isVisible(from)&&isVisible(to)){segments.push([from,to]);keys.push(key);}return {segments,key:keys.join(',')};}
export function volumeHaulCableVisibleSegments(points,isVisible,step=12){return volumeHaulCableVisibleSamples(volumeHaulCableSamples(points,step),isVisible);}
export function sameVolumeHaulPoints(a,b){if(!a||!b||a.length!==b.length)return false;for(let i=0;i<a.length;i++){const p=a[i],q=b[i];if(p[0]!==q[0]||p[1]!==q[1]||p[2]!==q[2])return false;}return true;}
// Inside a physical cave, the renderer's opening test is exactly installed
// chunk membership. Orbiting the optical eye does not change it. DEV cutaway
// still uses the real eye/aperture. Physical actor movement and terrain
// installations invalidate immediately, including a sub-4 m range crossing.
export function volumeHaulSectionNeedsRefresh(prev,camera,actor,aperture,geometry){
 if(!prev||prev.interior!==Boolean(camera.interior)||prev.geometry!==geometry)return true;
 if(camera.interior)return actor[0]!==prev.actor[0]||actor[1]!==prev.actor[1]||actor[2]!==prev.actor[2];
 return vlength(vsub(actor,prev.actor))>4||prev.aperture!==aperture||vlength(vsub(camera.eye,prev.eye))>3||vlength(vsub(camera.view,prev.view))>.012;
}
export function volumeHaulSectionSnapshot(camera,actor,aperture,geometry){return {interior:Boolean(camera.interior),actor:[...actor],aperture,geometry,eye:camera.interior?null:[...camera.eye],view:camera.interior?null:[...camera.view]};}
export function volumeHaulCableSectionMesh(segments){const out=[];for(let i=0;i<segments.length;i++){const [a,b]=segments[i];box(out,a,b,1.2,1.2);if(i%3===0)box(out,b,vadd(b,vscale(vnorm(b),4)),1.8,1.8,amber);}return mesh(out);}
export function volumeHaulCapsuleMesh(point,loaded){const up=vnorm(point),out=[],bottom=vadd(point,vscale(up,-6)),top=vadd(point,vscale(up,4));box(out,bottom,top,5.8,5.8);box(out,bottom,vadd(bottom,vscale(up,2)),6.1,6.1,amber);box(out,top,vadd(top,vscale(up,1.6)),4,4,amber);if(loaded)box(out,vadd(top,vscale(up,1.6)),vadd(top,vscale(up,3)),2,2,amber);return mesh(out);}
export function volumeUndergroundHeadMesh(head){
 const out=[],up=vnorm(head.base),origin=head.origin,body=vadd(head.base,vscale(up,3));
 box(out,body,vadd(body,vscale(up,10)),12,9);box(out,vadd(body,vscale(up,10)),vadd(body,vscale(up,12)),10,7,amber);
 for(const foot of head.feet){const delta=vsub(foot,head.base),flat=vsub(delta,vscale(up,vdot(delta,up))),top=vadd(head.base,vadd(flat,vscale(up,5)));box(out,foot,top,2.4,2.4,amber);box(out,foot,vadd(foot,vscale(up,2)),3.8,3.8);}
 // The carriage moves across its actual anchored face, then extends along
 // the cutter axis. Terrain-depth clipping hides the bit inside the rock.
 const offsets=[0,-16,16,-32,32,-48,48],levels=[0,16,32,48,-16],lane=head.visualTarget?.lane??head.lane??0,x=offsets[Math.floor(lane/levels.length)]??0,y=levels[lane%levels.length]??0;
 const carriage=vadd(origin,vadd(vscale(head.side,x),vscale(head.rise,y))),reach=Math.max(14,Math.min(161,head.visualTarget?.distance??head.cutDistance??0)),tip=vadd(carriage,vscale(head.axis,reach));
 box(out,origin,carriage,2.5,2.5);box(out,carriage,vadd(carriage,vscale(head.axis,Math.min(28,reach))),5,4.5);box(out,vadd(carriage,vscale(head.axis,Math.min(28,reach))),tip,2.6,2.6);
 box(out,vadd(tip,vscale(head.axis,-4)),vadd(tip,vscale(head.axis,4)),4.8,4.8,amber);return mesh(out);
}
const near=(p,q,r=45)=>q&&vlength(vsub(p,q))<=r;
const reason={ 'rock-in-cable-path':'Путь перекрыт породой','line-too-long':'Кабель закончился','discontinuous-player-path':'Кабель протянулся слишком далеко за шаг','shaft-head-distance':'Лебёдка должна стоять в 14–120 м от оголовка','invalid-landing':'Нижняя точка должна быть на глубине 70–650 м'};
const modes={trace:'Прокладка кабеля',upper:'На верхней площадке',down:'Спуск',lower:'На нижней площадке',up:'Подъём'};
export function attachVolumeHaulVisual(scene,state){
 const panel=document.createElement('section');panel.id='volume-haul-panel';panel.className='volume-haul-panel';panel.hidden=true;panel.innerHTML='<header>ШАХТНАЯ ЛЕБЁДКА <span data-haul-status></span></header><div data-haul-details></div><small data-haul-route hidden></small><small data-haul-factory hidden></small><small data-head-guide hidden></small><div class="haul-actions"><button data-haul-action="place">Установить лебёдку</button><button data-haul-action="begin">Проложить кабель</button><button data-haul-action="finish">Закрепить кабель</button><button data-haul-action="begin-retarget" title="Только после подтверждённой автоматической доставки; головка снята, капсула пуста и стоит наверху">Перенести нижнюю площадку</button><button data-haul-action="finish-shaft" title="Проверка настоящего свободного ствола над нижней площадкой; лебёдка должна стоять рядом, не над отверстием">Прямой ствол</button><button data-haul-action="cancel">Смотать</button><button data-haul-action="call">Вызвать капсулу</button><button data-haul-action="send">Отправить наверх</button></div><div data-haul-load><select data-haul-resource aria-label="Сырьё">'+VOLUME_HAUL_RAW.map(k=>'<option value="'+k+'">'+MATERIALS[k].name+'</option>').join('')+'</select><select data-haul-quantity aria-label="Количество">'+Array.from({length:VOLUME_HAUL_CAPACITY},(_,i)=>'<option value="'+(i+1)+'"'+(i+1===VOLUME_HAUL_CAPACITY?' selected':'')+'>'+(i+1)+'</option>').join('')+'</select><button data-haul-action="load">Загрузить</button><button data-haul-action="unload">Забрать</button><small data-haul-amount></small></div><div class="haul-actions" data-haul-head><small data-head-status></small><small data-head-materials></small><button data-haul-action="install-head">Установить головку</button><button data-haul-action="head-toggle">Автоподача</button><button data-haul-action="head-take">Забрать сырьё</button><button data-haul-action="head-remove">Снять головку</button></div>';
 document.getElementById('game')?.append(panel);if(!panel.isConnected)document.body.append(panel);
 let lastRouteAt=-Infinity,stationId=null,cable=null,route=null,sectionSamples=[],distance=0,last=0,mode=null,headKey='',headMesh=null,sectionCable=null,sectionCableKey='',sectionCamera=null,sectionCount=0;
 const act=(action)=>{if(action==='place'){scene.select('freight',true);return;}if(action==='install-head'){scene.select(false);state.headPlacement=true;state.headPreview=null;state.headPreviewAt=-Infinity;scene.message('Выбери стену с породой · ЛКМ — поставить головку, ПКМ — отменить');return;}const resource=panel.querySelector('[data-haul-resource]').value,requested=Number(panel.querySelector('[data-haul-quantity]').value),offer=volumeHaulCargoOffer(gameState,scene.snapshot?.volumeHaul?.cargo,resource,requested),quantity=offer[action];if(['load','unload'].includes(action)&&!quantity)return;state.dispatch?.('volume-haul',{action,...(action==='begin'?{stationId}:{}),...(['load','unload'].includes(action)?{resource,quantity}:{})});};
 for(const b of panel.querySelectorAll('button'))b.onclick=()=>{act(b.dataset.haulAction);b.blur();};for(const select of panel.querySelectorAll('select'))for(const event of ['keydown','keyup'])select.addEventListener(event,e=>e.stopPropagation());
 const show=(action,yes)=>{panel.querySelector('[data-haul-action="'+action+'"]').hidden=!yes;};
 const text=(node,value)=>{if(node.textContent!==value)node.textContent=value;};
 const refresh=()=>{
  const h=scene.snapshot?.volumeHaul,unlocked=volumeHaulUnlocked(scene.snapshot?.research?.volume),p=state.actor.position,point=vadd(p,vscale(vnorm(p),15)),station=scene.units.find(u=>u.kind==='freight'&&u.hp>0),own=h?.owner===state.session?.playerId;
  const abandoned=h?.mode==='trace'&&!scene.snapshot?.players?.[h.owner]?.connected;
  const nearHead=h?.head&&near(p,h.head.base,40);
  const nearStation=station&&volumeDistanceToFootprint(p,station,state.world.radius)<=42,upper=h?.points?.[0],lower=h?.points?.at(-1),atUpper=near(point,upper),atLower=h?.mode!=='trace'&&near(point,lower),deep=volumeDepth(state.world,p),atTrace=own&&h?.mode==='trace';
  panel.hidden=!unlocked||scene.inBag||state.menuOpen||Boolean(scene.building&&scene.building!=='freight'&&!atTrace)||(!h&&!nearStation&&Boolean(station))||(!h&&!station&&deep>24)||Boolean(h&&!atTrace&&!atUpper&&!atLower&&!nearStation&&!nearHead);
  if(panel.hidden)return;stationId=station?.id??null;
  const cargo=VOLUME_HAUL_RAW.reduce((n,k)=>n+(h?.cargo?.[k]??0),0),buffer=VOLUME_HAUL_RAW.reduce((n,k)=>n+(h?.upperBuffer?.[k]??0),0);
  text(panel.querySelector('[data-haul-status]'),h?(h.powered?'● ПИТАНИЕ':'○ НЕТ ПИТАНИЯ'):'1 ЛИНИЯ');
  text(panel.querySelector('[data-haul-details]'),h?((reason[h.reason]&&h.mode==='trace'?reason[h.reason]+' · вернись к концу кабеля':reason[h.reason])??((h.relocating?'Перенос нижней площадки · ':h.routeType==='shaft'?'Ствол · ':'')+modes[h.mode]+' · '+Math.round(h.length)+' м · груз '+cargo+'/'+VOLUME_HAUL_CAPACITY+' · буфер '+buffer+'/8'+(h.mode==='upper'&&cargo>0&&buffer>=8?' · Выход занят':''))):station?'Подойди к месту прокладки. Кабель повторит пройденный путь.':scene.snapshot?.research?.volume?.testAccess?'Испытательная линия. Поставь возле входа и проложи кабель.':'Одна временная линия после первой шахты. Поставь возле входа.');
  const routeNotice=panel.querySelector('[data-haul-route]'),factoryNotice=panel.querySelector('[data-haul-factory]');routeNotice.hidden=!(station&&(nearStation||atUpper));if(routeNotice.hidden)factoryNotice.hidden=true;
  // Limit topology inspection to UI cadence, not every rendered frame.
  if(!routeNotice.hidden&&performance.now()-lastRouteAt>=300){lastRouteAt=performance.now();const status=volumeCargoRouteStatus(station,scene.units,VOLUME_HAUL_RAW),labels={gap:'Нет следующей клетки',direction:'Неверное направление ленты',loop:'Замкнутый круг лент',unpowered:'Нет питания на линии',receiver:'Приёмник не принимает сырьё',full:'Приёмник заполнен',connected:'Приёмник: '+(items[status.receiver]?.[0]?.toLowerCase()??'устройство')+' · лент '+status.belts};routeNotice.dataset.status=status.status;const factory=volumeHaulFactoryGuidance(station,scene.units,scene.snapshot?.research?.volume);factoryNotice.hidden=!factory;text(factoryNotice,factory);const location=status.cell&&status.status!=='connected'?' · '+status.cell.x+', '+status.cell.y:'';text(routeNotice,'Выгрузка: '+labels[status.status]+location+(status.status==='gap'?' · можно забирать вручную':''));}
  show('place',!station&&deep<24);show('begin',!h&&nearStation);show('finish',atTrace&&deep>=70&&deep<=650&&!h.blocked&&(!h.relocating||state.actor.grounded));show('finish-shaft',atTrace&&!h.relocating&&deep>=70&&deep<=650);show('begin-retarget',Boolean(h&&volumeFeederUnlocked(scene.snapshot?.research?.volume)&&h.mode==='upper'&&cargo===0&&!h.head&&near(point,lower,20)&&state.actor.grounded));show('cancel',atTrace||Boolean(abandoned&&atUpper)||Boolean(h&&atUpper&&h.mode==='upper'&&cargo===0&&!h.head));text(panel.querySelector('[data-haul-action=cancel]'),h?.relocating?'Отмена переноса':'Смотать');show('call',Boolean(h&&h.mode==='upper'&&(atUpper||atLower)&&cargo===0));show('send',Boolean(h&&h.mode==='lower'&&atLower));const loadPanel=panel.querySelector('[data-haul-load]');loadPanel.hidden=!(h?.mode==='lower'&&atLower);if(!loadPanel.hidden){const selected=loadPanel.querySelector('[data-haul-resource]').value,requested=Number(loadPanel.querySelector('[data-haul-quantity]').value),offer=volumeHaulCargoOffer(gameState,h.cargo,selected,requested),load=loadPanel.querySelector('[data-haul-action=load]'),unload=loadPanel.querySelector('[data-haul-action=unload]');text(load,`Загрузить ${offer.load||''}`.trim());text(unload,`Забрать ${offer.unload||''}`.trim());load.disabled=!offer.load;unload.disabled=!offer.unload;text(loadPanel.querySelector('[data-haul-amount]'),`Рюкзак ${offer.available} · в капсуле ${offer.loaded} · свободно ${offer.free}/${VOLUME_HAUL_CAPACITY}`);}
  const head=h?.head,headUnlocked=volumeHeadUnlocked(scene.snapshot?.research?.volume);panel.querySelector('[data-haul-head]').hidden=!(headUnlocked&&(atLower||nearHead||atUpper&&head));
  show('install-head',Boolean(headUnlocked&&atLower&&!head&&scene.stock.drill>0));show('head-toggle',Boolean(nearHead));show('head-take',Boolean(nearHead));show('head-remove',Boolean(nearHead));const headReasons={'no-power':'Нет питания','cable-blocked':'Кабель перекрыт','disabled':'Резак остановлен · остаток отправляется','buffer-full':'Ожидает капсулу','foundation-lost':'Потеря опоры','foundation-protected':'Опоры защищены · переместите резак','vein-exhausted-or-out-of-reach':'Грань исчерпана','head-outside-lower-landing':'Вне нижней площадки'};
  text(panel.querySelector('[data-head-status]'),head?('Головка · '+(headReasons[head.reason]??(head.process?MATERIALS[head.process]?.name??'Порода':'Готова'))+' · '+Object.values(head.buffer).reduce((a,b)=>a+b,0)+'/16'+(!head.collisionActive?' · отойди от опор':'')):state.headPlacement?'Наведи на боковую стену':'Переносной модуль использует один бур');
  const contents=VOLUME_HAUL_RAW.filter(k=>(head?.buffer?.[k]??0)>0).map(k=>MATERIALS[k].name+' '+head.buffer[k]);
  text(panel.querySelector('[data-head-materials]'),head?'Приоритет: '+(MATERIALS[head.material]?.name??'Порода')+' · '+(contents.length?contents.join(' · '):'Буфер пуст'):'');
  text(panel.querySelector('[data-haul-action=head-toggle]'),head?.enabled?'Остановить резак':'Запустить резак');
  const headCount=Object.values(head?.buffer??{}).reduce((a,b)=>a+b,0);const guide=panel.querySelector('[data-head-guide]'),guidance=volumeHaulGuidance(h,scene.snapshot?.research?.volume,{cargo,headCount,atLower,stationPresent:Boolean(station),canRetarget:!panel.querySelector('[data-haul-action=begin-retarget]').hidden});guide.hidden=!guidance;text(guide,guidance);panel.querySelector('[data-haul-action=head-remove]').disabled=headCount>0;panel.querySelector('[data-haul-action=head-remove]').title=headCount>0?'Останови резак и дождись автоматической отправки остатка':'';panel.querySelector('[data-haul-action=head-take]').disabled=headCount===0;
 };
 state.collectVolumeHaul=()=>{
  refresh();const h=scene.snapshot?.volumeHaul;if(!h?.points?.length){cable=null;route=null;sectionCable=null;sectionCamera=null;sectionSamples=[];sectionCableKey='';sectionCount=0;return [];}
  const points=h.mode==='trace'&&h.tip&&vlength(vsub(h.points.at(-1),h.tip))>.1?[...h.points,h.tip]:h.points;if(!sameVolumeHaulPoints(points,route?.points)){const stable=points.map(p=>[...p]);sectionCableKey='';sectionCable=null;sectionCamera=null;sectionSamples=volumeHaulCableSamples(stable);cable=volumeHaulCableMesh(stable);const cumulative=[0];for(let i=1;i<stable.length;i++)cumulative.push(cumulative.at(-1)+vlength(vsub(stable[i],stable[i-1])));route={ok:true,points:stable,cumulative,length:cumulative.at(-1),lower:stable.at(-1)};}
  const out=[],depth=volumeDepth(state.world,state.actor.position),cut=state.camera.cutaway??0,aperture=state.renderer.aperture,clipped=depth>45&&(state.camera.interior||cut>=.76);
  if(!state.camera.interior&&caveSectionPreparing(cut,depth,aperture,state.renderer.sectionReady)){state.haulRenderMetrics={pending:true,segments:0};return out;}
  const visible=p=>!clipped||(volumeDistanceMemo(p,state.actor.position)<=540&&state.renderer.isSectionVisible(p,state.camera,true));
  if(clipped){const cam=state.camera,geometry=cam.interior?state.renderer.geometryRevision:null;
   if(volumeHaulSectionNeedsRefresh(sectionCamera,cam,state.actor.position,aperture,geometry)){sectionCamera=volumeHaulSectionSnapshot(cam,state.actor.position,aperture,geometry);const selected=volumeHaulCableVisibleSamples(sectionSamples,visible);if(!sectionCable||selected.key!==sectionCableKey){sectionCableKey=selected.key;sectionCable=volumeHaulCableSectionMesh(selected.segments);}sectionCount=selected.segments.length;}
   state.haulRenderMetrics={pending:false,segments:sectionCount};if(sectionCable?.vertices.length)out.push(sectionCable);
  }else if(cable?.vertices.length){out.push(cable);state.haulRenderMetrics={pending:false,segments:points.length-1};}
  if(h.head){const k=JSON.stringify([h.head.base,h.head.axis,h.head.feet,h.head.visualTarget?.lane??h.head.lane,h.head.visualTarget?.distance??h.head.cutDistance]);if(k!==headKey){headKey=k;headMesh=volumeUndergroundHeadMesh(h.head);}if(headMesh&&visible(vadd(h.head.base,vscale(vnorm(h.head.base),6))))out.push(headMesh);}else{headKey='';headMesh=null;}
  if(h.position&&route?.length){const now=performance.now(),dt=Math.max(0,Math.min(100,now-last));last=now;if(mode!==h.mode||Math.abs(h.distance-distance)>15){distance=h.distance;mode=h.mode;}else distance+=(h.distance-distance)*(1-Math.exp(-dt/65));const at=volumeHaulPosition(route,distance);if(visible(at))out.push(volumeHaulCapsuleMesh(at,Object.values(h.cargo).some(n=>n>0)));}
  return out;
 };
 scene.events.once('shutdown',()=>panel.remove());
}
