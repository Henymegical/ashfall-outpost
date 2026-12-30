import {freightResources,freightReach,freightDuration,freightCargoDescription,FREIGHT_BATCH,FREIGHT_RANGE,caveFreightSite} from '../shared/simulation/freight.js';
import {MATERIALS} from '../shared/simulation/materials.js';
import {PixelBrush} from './pixel-brush.js';
import {cameraSettings} from './projection.js';
import './cave-freight.css';
const text=(el,value)=>{const s=String(value);if(el.textContent!==s)el.textContent=s;};
function panel(){
 let node=document.getElementById('cave-freight');if(node)return node;
 node=document.createElement('aside');node.id='cave-freight';node.hidden=true;node.setAttribute('aria-label','Грузовая линия');
 node.innerHTML='<header><span>ГРУЗОВАЯ ЛИНИЯ</span><strong>Подъём сырья</strong></header><div class="freight-state"></div><div class="freight-progress"><i></i></div><div class="freight-controls"><label>Материал <select aria-label="Материал для подъёма"></select></label><button data-load="1">1</button><button data-load="batch">До 8</button></div><small class="freight-feedback"></small>';
 const select=node.querySelector('select');for(const key of freightResources){const option=document.createElement('option');option.value=key;select.append(option);}
 document.body.append(node);return node;
}
export function hideCaveFreight(){const node=document.getElementById('cave-freight');if(node){node.hidden=true;node.querySelector('.freight-feedback').textContent='';}}
function paintLanding(scene,site,station){
 if(!scene.freightLanding?.view?.scene)scene.freightLanding={view:scene.add.graphics(),key:''};
 const {view}=scene.freightLanding;
 const visible=Boolean(station&&site);view.setVisible(visible);if(!visible)return;
 const key=[cameraSettings.yaw,site.x,site.y,station.powered,station.freightCount>0,station.freightDepth===scene.layout.sector].join(':');
 if(key===scene.freightLanding.key)return;scene.freightLanding.key=key;
 const p=scene.layout.relief.project(site.x,site.y),g=new PixelBrush(view.clear().setPosition(p.x,p.y));
 const pt=(x,y,z=0)=>{const q=scene.layout.relief.project(site.x+x,site.y+y,z);return {x:q.x-p.x,y:q.y-p.y};};
 // Compact metal cargo platform with a hatch, brackets and restrained status
 // lights, built on floor without blocking the natural cave route.
 const ring=[[-25,-15],[19,-15],[25,-7],[25,14],[-20,14],[-25,7]];
 const plane=z=>ring.map(([x,y])=>pt(x,y,z)),outer=plane(0),upper=plane(4);
 g.fillStyle(0x252633).fillPoints(outer,true);g.fillStyle(0x64666f).fillPoints(upper,true);
 const inside=[[-17,-10],[17,-10],[17,9],[-17,9]].map(([x,y])=>pt(x,y,5));
 g.fillStyle(0x333c48).fillPoints(inside,true);
 for(let y=-7;y<=8;y+=5){const a=pt(-14,y,6),b=pt(14,y,6);g.lineStyle(1.6,0x839087,.7).lineBetween(a.x,a.y,b.x,b.y);}
 for(const [x,y] of [[-21,-11],[21,-11],[-21,10],[21,10]]){
   const b=pt(x,y,4),t=pt(x,y,17);g.lineStyle(4,0x272b35).lineBetween(b.x,b.y,t.x,t.y);g.lineStyle(2,0xa99d8c).lineBetween(b.x,b.y,t.x,t.y);
   g.fillStyle(station.powered?station.freightCount>0?0xd7b47c:0x96cab0:0x796f71).fillRect(t.x-2,t.y-2,4,4);
 }
 view.setDepth(10000+p.y-.3);
}
export function updateCaveFreight(scene,station,bag,send){
 const available=station&&freightReach(station)>=scene.layout.sector,site=available?caveFreightSite(scene.layout):null;
 paintLanding(scene,site,available?station:null);
 const position=scene.motion?.position??scene.position,near=site&&Math.hypot(site.x-position.x,site.y-position.y)<=FREIGHT_RANGE;
 const node=panel();node.hidden=!near;if(!near)return;
 const select=node.querySelector('select'),state=node.querySelector('.freight-state'),bar=node.querySelector('.freight-progress i');
 let hasAny=false;
 for(const option of select.options){const key=option.value,n=bag[key]??0,capacity=Math.max(0,FREIGHT_BATCH-(station[key]??0));option.disabled=n<1||capacity<1;hasAny||=!option.disabled;text(option,MATERIALS[key].short+' · '+n);}
 if(select.selectedOptions[0]?.disabled||!select.value){const first=[...select.options].find(o=>!o.disabled);if(first)select.value=first.value;}
 const refreshButtons=()=>{
   const key=select.value,n=bag[key]??0,max=Math.min(FREIGHT_BATCH,n,Math.max(0,FREIGHT_BATCH-(station[key]??0)));
   for(const button of node.querySelectorAll('button[data-load]')){
    const qty=button.dataset.load==='1'?1:max;
    button.disabled=!station.powered||station.freightCount>0||max<1;
    button.onclick=()=>{if(!button.disabled)send(key,qty,msg=>{text(node.querySelector('.freight-feedback'),msg);});};
   }
 };
 select.onchange=refreshButtons;refreshButtons();
 const busy=station.freightCount>0,remaining=busy?Math.max(0,freightDuration(station.freightDepth)-station.elapsed):0;
 text(state,!station.powered?'Нет питания на поверхности':busy?freightCargoDescription(station)+' · '+Math.ceil(remaining/1000)+' с':!hasAny?'Нет сырья или заполнен буфер':'Отправка до 8 ед. на поверхность');
 bar.style.width=(busy?Math.min(1,station.elapsed/freightDuration(station.freightDepth))*100:0)+'%';
}
