import {FOLLOW_STAGE,FOLLOW_UPGRADE,PROBE_BUFFER,probeCargoCount} from '../shared/simulation/cave-probe-follow.js';
import {wallMineCandidate} from '../shared/simulation/cave-excavation.js';
import {caveOreAt} from '../shared/simulation/ore-geology.js';
import {caveIndustryNetwork,caveIndustryLink,PROBE_RANGE,PROBE_TIME,CARRIER_UPGRADE} from '../shared/simulation/cave-industry.js';
import {freightReach} from '../shared/simulation/freight.js';
import {materialNames} from '../shared/simulation/materials.js';
import {PixelBrush} from './pixel-brush.js';
import {cameraSettings} from './projection.js';
import './cave-industry.css';
const text=(el,v)=>{const s=String(v??'');if(el.textContent!==s)el.textContent=s;};
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const shown=(el,on)=>{if(el.hidden===Boolean(on))el.hidden=!on;};
function panel(){
 let el=document.getElementById('cave-industry');if(el)return el;
 el=document.createElement('details');el.id='cave-industry';el.hidden=true;el.innerHTML='<summary>Полевое освоение</summary><div class="industry-content"><div class="industry-line"></div><div class="industry-actions"><button data-industry-action="cave-cable-place">Кабель · 1 проводник</button><button data-industry-action="cave-cable-remove">Снять кабель</button><button data-industry-action="cave-probe-deploy">Поставить экстрактор</button></div><div class="industry-probe" hidden><strong></strong><div class="industry-progress"><i></i></div><small></small><div class="industry-actions"><button data-industry-action="cave-probe-take">Забрать руду</button><button data-industry-action="cave-probe-remove">Снять модуль</button><button data-industry-action="cave-probe-auto">Грузовая капсула · Мех1 Акк1 Пр1</button><button data-industry-action="cave-probe-follow">Геологический привод</button></div></div><div class="industry-carrier" hidden><small></small><button data-industry-action="cave-carrier-take">Забрать груз капсулы</button></div><small class="industry-feedback"></small></div>';
 document.body.append(el);return el;
}
export function hideCaveIndustry(){const el=document.getElementById('cave-industry');if(el){el.hidden=true;el.open=false;el.querySelector('.industry-feedback').textContent='';}}
function prepare(scene){
 let state=scene.industryVisual;
 if(state?.cables?.scene)return state;
 state={cables:scene.add.graphics().setDepth(-10.2),probes:new Map(),carriers:new Map(),key:''};scene.industryVisual=state;return state;
}
function drawCable(g,layout,a,b,on){
 const p=layout.relief.project(a.x,a.y,1),q=layout.relief.project(b.x,b.y,1),color=on?0xc1a27a:0x6a737b;
 g.lineStyle(3.2,0x292d37,.9).lineBetween(p.x,p.y,q.x,q.y);
 g.lineStyle(1.6,color,.85).lineBetween(p.x,p.y,q.x,q.y);
 const n=Math.max(1,Math.ceil(dist(a,b)/18));for(let i=1;i<n;i++){
 const t=i/n,m=layout.relief.project(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t,1);g.fillStyle(on?0xe2c69a:0x889399,.72).fillRect(m.x-1,m.y-1,2,2);
 }
}
function drawProbe(scene,view,p,time){
 const ground=scene.layout.relief.project,origin=ground(p.x,p.y),moving=p.status==='relocating',face=ground(p.relocation?.x??p.faceX,p.relocation?.y??p.faceY,12);
 const g=new PixelBrush(view.clear().setPosition(origin.x,origin.y));view.setDepth(10000+origin.y+.12);
 const dx=face.x-origin.x,dy=face.y-origin.y,len=Math.hypot(dx,dy)||1,a={x:dx/len,y:dy/len},n={x:-a.y,y:a.x};
 const lift=moving?3+Math.round(Math.sin(time*.008)*1.6):0,pt=(u,v,z=0)=>({x:a.x*u+n.x*v,y:a.y*u+n.y*v-z-lift});
 const color=p.powered?0xa9d1bc:0x6f777e,active=p.status==='working';
 g.fillStyle(0x171c28,.5).fillEllipse(0,0,26,12);
 g.fillStyle(0x303743).fillPoints([pt(-12,-10),pt(12,-10),pt(14,8),pt(-11,9)],true);
 g.fillStyle(0x74878a).fillPoints([pt(-11,-9,4),pt(11,-9,4),pt(12,7,4),pt(-10,8,4)],true);
 g.fillStyle(0x3c5059).fillPoints([pt(-9,-7,4),pt(5,-7,4),pt(5,7,4),pt(-9,7,4)],true);
 const head=pt(10+(active?3*Math.sin(time*.008):0),0,11),tail=pt(-4,0,11);
 g.lineStyle(6.4,0x262b35).lineBetween(tail.x,tail.y,head.x,head.y);
 g.lineStyle(3.2,0xa59c8c).lineBetween(tail.x,tail.y,head.x,head.y);
 g.fillStyle(0xc3b28e).fillEllipse(head.x,head.y,7,7);
 const light=pt(-8,4,8);g.fillStyle(color).fillRect(light.x-1.6,light.y-1.6,3.2,3.2);
 if(p.followEnabled){const a=pt(-10,-5,6),b=pt(-3,-5,6);g.lineStyle(2,0xd7ae72,.85).lineBetween(a.x,a.y,b.x,b.y);}
 if(moving){g.fillStyle(0x9fe0dd,.24).fillEllipse(0,-1,18,6);for(let i=0;i<3;i++){const age=((time*.002+i*.33)%1),q=pt(-12-age*9,(i-1)*5,-4);g.fillStyle(0xa6c9c1,.42*(1-age)).fillRect(q.x,q.y,1.6,1.6);}}
 if(active){for(let i=0;i<4;i++){const age=((time*.003+i*.25)%1),x=dx*(.8+age*.16)+n.x*Math.sin(i*2.7+age*6)*4,y=dy*(.8+age*.16)+n.y*Math.sin(i*2.7+age*6)*4-2-age*7;
   g.fillStyle(i%2?0xa98d72:0xf0cd91,(1-age)*.8).fillRect(x,y,1.6,1.6);}}
}
function drawCarrier(scene,view,p,time){
 const place=scene.layout.relief.project(p.x,p.y),bob=Math.round(Math.sin(time*.006+p.x*.03)*1.6);
 const g=new PixelBrush(view.clear().setPosition(place.x,place.y));view.setDepth(10000+place.y+.3);
 g.fillStyle(0x121722,.5).fillEllipse(0,0,20,9);
 g.fillStyle(p.status==='waiting-power'?0x56606d:0x9bd5df,.36).fillEllipse(0,-2,14,5);
 g.fillStyle(0x25313d).fillPoints([{x:-11,y:-13+bob},{x:-6,y:-20+bob},{x:7,y:-20+bob},{x:12,y:-13+bob},{x:8,y:-7+bob},{x:-8,y:-7+bob}],true);
 g.fillStyle(0x879a9d).fillPoints([{x:-9,y:-14+bob},{x:-5,y:-19+bob},{x:6,y:-19+bob},{x:10,y:-14+bob},{x:6,y:-11+bob},{x:-6,y:-11+bob}],true);
 g.fillStyle(p.count?0xbca16e:0x536e76).fillRect(-5,-17+bob,10,5);
 g.fillStyle(p.status==='blocked'||p.status==='waiting-buffer'?0xf0af76:p.status==='waiting-power'?0x677981:0x9edee3).fillRect(-1.6,-10+bob,3.2,3.2);
}
export function updateCaveIndustryVisual(scene,industry,station,veins,bag,stock,targetId,send,time=0){
 if(!industry)industry={nodes:[],probes:[],carriers:[],revision:0};
 const visual=prepare(scene),available=station&&freightReach(station)>=scene.layout.sector;
 const position=scene.motion?.position??scene.position,joined=caveIndustryNetwork(scene.layout,industry,veins);
 const powered=Boolean(available&&station.powered);
 const key=JSON.stringify([cameraSettings.yaw,scene.layout.dug?.size,powered,industry.nodes,industry.probes.map(p=>[p.id,p.x,p.y,p.powered])]);
 if(key!==visual.key){
   visual.key=key;const g=new PixelBrush(visual.cables.clear());
   for(const link of joined.links)drawCable(g,scene.layout,link.a,link.b,powered);
   for(const node of industry.nodes){const p=scene.layout.relief.project(node.x,node.y,1);g.fillStyle(0x303a43).fillRect(p.x-3,p.y-3,6,6);g.fillStyle(powered&&joined.connected.has(node.id)?0xe1b983:0x777e84).fillRect(p.x-1.6,p.y-1.6,3.2,3.2);}
   for(const probe of industry.probes){const parent=caveIndustryLink(scene.layout,industry,veins,probe);if(parent)drawCable(g,scene.layout,parent,probe,powered);}
 }
 const ids=new Set(industry.probes.map(p=>p.id));for(const [id,view] of visual.probes)if(!ids.has(id)){view.destroy();visual.probes.delete(id);}
 for(const probe of industry.probes){let view=visual.probes.get(probe.id);if(!view){view=scene.add.graphics();visual.probes.set(probe.id,view);}drawProbe(scene,view,probe,time);}
 const capsules=industry.carriers??[],carrierIds=new Set(capsules.map(p=>p.id));
 for(const [id,view] of visual.carriers)if(!carrierIds.has(id)){view.destroy();visual.carriers.delete(id);}
 for(const p of capsules){let view=visual.carriers.get(p.id);if(!view){view=scene.add.graphics();visual.carriers.set(p.id,view);}drawCarrier(scene,view,p,time);}
 const el=panel();el.hidden=!available&&!industry.nodes.length&&!industry.probes.length&&!capsules.length;if(el.hidden)return;
 if(scene.game.canvas?.matches(':hover')&&targetId?.startsWith('wall:')&&wallMineCandidate(scene.layout,position,Number(targetId.slice(5))))scene.industryTarget=targetId;
 if(!scene.industryTarget||!wallMineCandidate(scene.layout,position,Number(scene.industryTarget.slice(5))))scene.industryTarget=null;
 targetId=scene.industryTarget;
 const linked=Boolean(caveIndustryLink(scene.layout,industry,veins,position)),nearNode=industry.nodes.some(n=>dist(position,n)<=PROBE_RANGE),probe=industry.probes.filter(p=>dist(p,position)<=PROBE_RANGE).sort((a,b)=>dist(a,position)-dist(b,position))[0];
 const stage=scene.snapshot?.cave?.rocketModules??scene.base?.expedition?.rocketModules??0;
 const carrier=capsules.filter(p=>dist(p,position)<=PROBE_RANGE).sort((a,b)=>dist(a,position)-dist(b,position))[0];
 text(el.querySelector('.industry-line'),available?(powered?'Питание линии':'Питание отключено')+' · '+(linked?'Связь есть':'Вне линии')+' · проводник '+(bag.wire??0)+' · модулей '+(stock?.caveprobe??0):'Грузовая линия на этой глубине недоступна');
 const deploy=el.querySelector('[data-industry-action=cave-probe-deploy]'),mineral=targetId&&caveOreAt(scene.layout,Number(targetId.slice(5)));
 text(deploy, targetId?'Экстрактор · '+(mineral?.name??'порода'):'Наведи прицел на открытую грань');
 const can={
   'cave-cable-place':available&&linked&&(bag.wire??0)>0,
   'cave-cable-remove':nearNode,
   'cave-probe-deploy':available&&linked&&(stock?.caveprobe??0)>0&&targetId?.startsWith('wall:'),
   'cave-probe-take':Boolean(probe&&Object.values(probe.cargo).some(n=>n>0)),
   'cave-probe-remove':Boolean(probe&&!capsules.some(c=>c.probeId===probe.id&&c.count>0)),
   'cave-probe-auto':Boolean(available&&probe&&!probe.autoEnabled&&Object.entries(CARRIER_UPGRADE).every(([k,n])=>(bag[k]??0)>=n)),
   'cave-probe-follow':Boolean(available&&probe&&!probe.followEnabled&&stage>=FOLLOW_STAGE&&caveOreAt(scene.layout,probe.targetId)&&Object.entries(FOLLOW_UPGRADE).every(([k,n])=>(bag[k]??0)>=n)),
   'cave-carrier-take':Boolean(carrier?.count),
 };
 for(const button of el.querySelectorAll('button[data-industry-action]')){
   const type=button.dataset.industryAction;button.disabled=!can[type];
   button.onclick=()=>{if(button.disabled)return;const fields=type==='cave-probe-deploy'?{targetId}:type.startsWith('cave-probe-')?{targetId:probe.id}:type==='cave-carrier-take'?{targetId:carrier.id}:{};send(type,fields,msg=>text(el.querySelector('.industry-feedback'),msg));};
 }
 const detail=el.querySelector('.industry-probe');shown(detail,Boolean(probe));
 if(probe){const status={'working':'Экстрактор работает','done':'Выработка завершена','blocked':'Грань недоступна','relocating':'Перемещение вдоль жилы','waiting-link':'Продли кабель к следующей грани','waiting-buffer':'Буфер заполнен','waiting-cargo':'Ожидание грузовой капсулы','vein-end':'Доступная часть жилы выработана','waiting-power':'Нет питания линии'};text(detail.querySelector('strong'),status[probe.status]??'Экстрактор ожидает');
  detail.querySelector('.industry-progress i').style.width=(probe.relocation?0:Math.min(100,probe.elapsed/PROBE_TIME*100))+'%';
  const cargo=Object.entries(probe.cargo).map(([k,n])=>materialNames[k]+' '+n).join(' · ')||'Буфер пуст';text(detail.querySelector('small'),(probe.followEnabled?(materialNames[probe.followKey]??'Жила')+' · '+probeCargoCount(probe)+'/'+PROBE_BUFFER+' · ':'')+cargo);}
 const auto=detail.querySelector('[data-industry-action=cave-probe-auto]');text(auto,probe?.autoEnabled?'Автовывоз установлен':'Капсула · мех. 1 / яч. 1 / пров. 1');
 const follow=detail.querySelector('[data-industry-action=cave-probe-follow]');text(follow,probe?.followEnabled?'Привод жилы установлен':stage<FOLLOW_STAGE?'Привод жилы · ступень 4':'Привод · мех. 2 / плата 1 / яч. 1 / пров. 2');
 const cap=el.querySelector('.industry-carrier');shown(cap,Boolean(carrier));if(carrier)text(cap.querySelector('small'),(carrier.count?materialNames[carrier.resource]+' ×'+carrier.count:'Пустая капсула')+' · '+({moving:'к подъёмнику',returning:'возврат',blocked:'линия прервана','waiting-power':'нет питания','waiting-buffer':'буфер полон','waiting-lift':'ожидание лифта'}[carrier.status]??carrier.status));
 if(scene.industryNotice)text(el.querySelector('.industry-feedback'),scene.industryNotice);
}
