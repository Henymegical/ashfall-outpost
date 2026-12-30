import {worldAddress,surfaceMouthAnchor} from '../shared/simulation/underground-topology.js';
import {activeTerrain} from '../shared/simulation/terrain.js';
import {annexDiscovered} from '../shared/simulation/cave-annexes.js';
import {surveyCave,centerOf} from '../shared/simulation/cave-layout.js';
import {MAX_CAVE_SECTOR,caveStratum,shaftSite,shaftDiscovered} from '../shared/simulation/cave-sector.js';
import {caveOreAt} from '../shared/simulation/ore-geology.js';
import {caveNavigationPlan} from '../shared/simulation/cave-nav.js';
import {caveFreightSite,freightReach,freightStation} from '../shared/simulation/freight.js';
import {caveIndustryNetwork,serializeCaveIndustry} from '../shared/simulation/cave-industry.js';
import {excavationOpen} from '../shared/simulation/cave-excavation.js';
import {isCaveBoss} from '../shared/simulation/cave-creatures.js';
import './cave-survey.css';

const CELL=64,dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const color=n=>'#'+n.toString(16).padStart(6,'0');
const text=(el,value)=>{const s=String(value);if(el.textContent!==s)el.textContent=s;};
const viewPosition=scene=>scene.motion?.position??scene.position;
const inCave=scene=>Boolean(scene?.layout&&(scene.zone==='cave'||scene.zone==='passage'||['Cave','Passage'].includes(scene.sys.settings.key)));
function ensureDom(){
 let panel=document.getElementById('cave-survey'),toggle=document.getElementById('cave-survey-toggle');
 if(!toggle){toggle=document.createElement('button');toggle.id='cave-survey-toggle';toggle.hidden=true;toggle.textContent='Карта недр · M';toggle.type='button';toggle.setAttribute('aria-pressed','false');document.body.append(toggle);}
 if(panel)return {panel,toggle};
 panel=document.createElement('aside');panel.id='cave-survey';panel.hidden=true;panel.setAttribute('aria-label','Карта подземного мира');
 panel.innerHTML='<header><div><span>ПОДЗЕМНАЯ КАРТОГРАФИЯ</span><strong class="survey-title"></strong></div><div class="survey-header-end"><span class="survey-mode"></span><button class="survey-close" title="Закрыть" aria-label="Закрыть">×</button></div></header><div class="survey-body"><div class="survey-main"><canvas width="680" height="540" aria-label="Схема проходов"></canvas><div class="survey-legend"><span><i style="background:#efb97e"></i> Подъём</span><span><i style="background:#95d6c3"></i> Спуск</span><span><i style="background:#d9bd75"></i> Кабель / груз</span><span><i style="background:#f9f1d2"></i> Игрок</span></div><div class="survey-routes"><button data-cave-route="up">До подъёма</button><button data-cave-route="down">До спуска</button><button data-cave-route="lift">До лифта</button><button data-cave-route="clear">Сброс</button></div><div class="survey-route-note"></div></div><div class="survey-side"><div class="survey-depth-heading">ГЛУБИНЫ</div><div class="survey-depth-grid"></div><div class="survey-info"></div><button class="survey-geology">Геология: скрыта</button><small>План маршрута учитывает реальные стены и добытые клетки. Нажми на открытый участок, чтобы отметить путь, или выбери цель ниже карты. Перемещения только вручную.</small></div></div><footer><span>Открытая тестовая карта · без телепортации</span><span>M / Esc — закрыть</span></footer>';
 const grid=panel.querySelector('.survey-depth-grid');for(let n=1;n<=MAX_CAVE_SECTOR;n++){const b=document.createElement('button');b.type='button';b.dataset.depth=String(n);b.textContent=String(n).padStart(2,'0');b.title=caveStratum(n).name;grid.append(b);}
 document.body.append(panel);return {panel,toggle};
}
function stateOf(scene){
 const seed=scene.layout.seed,epoch=scene.snapshot?.epoch??0,key=seed+':'+epoch;
 if(scene.caveSurvey?.key===key)return scene.caveSurvey;
 return scene.caveSurvey={key,open:false,selected:scene.layout.sector,current:scene.layout.sector,geology:false,target:'up',route:null,routeKey:'',lastPaint:-Infinity,plans:new Map(),known:new Map(),background:null};
}
function close(scene){const {panel,toggle}=ensureDom();if(scene.caveSurvey)scene.caveSurvey.open=false;panel.hidden=true;toggle.setAttribute('aria-pressed','false');}
export function hideCaveSurvey(scene){const panel=document.getElementById('cave-survey'),toggle=document.getElementById('cave-survey-toggle');if(scene?.caveSurvey)scene.caveSurvey.open=false;if(panel)panel.hidden=true;if(toggle){toggle.hidden=true;toggle.setAttribute('aria-pressed','false');}}
export function initCaveSurvey(scene){
 const {panel,toggle}=ensureDom();
 const toggleMap=()=>{if(!inCave(scene)||scene.inBag)return;const s=stateOf(scene);if(s.open){close(scene);return;}
  s.open=true;s.selected=scene.layout.sector;s.current=scene.layout.sector;s.lastPaint=-Infinity;s.routeKey='';panel.hidden=false;toggle.setAttribute('aria-pressed','true');bindPanel(scene,s,panel);};
 const key=e=>{if(!e.repeat&&!e.target?.closest?.('input,textarea,[contenteditable=true]'))toggleMap();};
 const esc=()=>{if(inCave(scene)&&scene.caveSurvey?.open)close(scene);};
 scene.input.keyboard.on('keydown-M',key);scene.input.keyboard.on('keydown-ESC',esc);
 scene.caveSurveyToggle=toggleMap;
 scene.events.once('shutdown',()=>{scene.input.keyboard.off('keydown-M',key);scene.input.keyboard.off('keydown-ESC',esc);hideCaveSurvey(scene);});
}
function bindPanel(scene,s,panel){
 panel.querySelector('.survey-close').onclick=()=>close(scene);
 panel.querySelector('.survey-geology').onclick=()=>{s.geology=!s.geology;s.background=null;s.lastPaint=-Infinity;};
 for(const btn of panel.querySelectorAll('[data-depth]'))btn.onclick=()=>{s.selected=Number(btn.dataset.depth);s.routeKey='';s.background=null;s.lastPaint=-Infinity;};
 for(const btn of panel.querySelectorAll('[data-cave-route]'))btn.onclick=()=>{s.target=btn.dataset.caveRoute;s.routeKey='';s.lastPaint=-Infinity;};
 panel.querySelector('canvas').onclick=e=>{
  if(s.selected!==scene.layout.sector||!s.mapTransform)return;
  const r=e.currentTarget.getBoundingClientRect(),m=s.mapTransform,x=(e.clientX-r.left)*e.currentTarget.width/r.width,y=(e.clientY-r.top)*e.currentTarget.height/r.height;
  const p={x:(x-m.ox)/m.scale*CELL,y:(y-m.oy)/m.scale*CELL};
  if(p.x<0||p.y<0||p.x>scene.layout.relief.width||p.y>scene.layout.relief.heightUnits)return;
  s.target={x:p.x,y:p.y};s.routeKey='';s.lastPaint=-Infinity;
 };
}
function simpleVeins(list){return (list??[]).filter(v=>!v.excavation).map(v=>({id:v.id,x:(v.center??v).x,y:(v.center??v).y,sealed:!!v.sealed}));}
function naturalVeins(layout,depleted){return layout.grid.flatMap((row,y)=>row.flatMap((ch,x)=>ch==='c'&&!depleted?.has(y*row.length+x)?[{...centerOf(x,y),id:y*row.length+x,sealed:layout.pockets?.some(p=>p.gateId===y*row.length+x)}]:[]));}
function currentData(scene){
 const layout=scene.layout,station=freightStation(scene.snapshot?Object.values(scene.snapshot.units??{}):scene.units??scene.base?.units??[]),snap=scene.snapshot?.cave;
 if(layout.passage)return {layout,veins:[],vents:[],enemies:[],industry:null,station,current:true,live:true};
 return {layout,veins:simpleVeins(snap?.veins??scene.veins),vents:snap?.vents??scene.vents??[],enemies:snap?.enemies??scene.enemies??[],industry:snap?.industry??scene.industry,station,current:true,live:true};
}
function knownDepths(scene,s){
 const depths=new Set([scene.layout.sector,...(scene.snapshot?.cave?.expeditionSummary?.depths??[]),...Object.keys(scene.base?.expedition?.levels??scene.expedition?.levels??{}).map(Number),...s.known.keys()]);
 return depths;
}
function selectedData(scene,s,live){
 if(s.selected===scene.layout.sector)return live;
 const cached=s.known.get(s.selected);
 if(cached)return {...cached,station:live.station,current:false,live:false,cached:true};
 let plan=s.plans.get(s.selected);if(!plan){plan=surveyCave(s.selected,scene.layout.seed);s.plans.set(s.selected,plan);}
 const progress=scene.base?.expedition?.levels?.[s.selected]??scene.expedition?.levels?.[s.selected];
 if(progress)excavationOpen(plan,progress.depleted);
 return {layout:plan,veins:naturalVeins(plan,progress?.depleted),vents:[],enemies:[],industry:progress?.industry??null,station:live.station,current:false,live:!!progress};
}
function remember(s,live){
 if(live.layout.passage)return;
 const key=live.layout.sector,copy={layout:live.layout,veins:live.veins,industry:live.industry?serializeCaveIndustry(live.industry):null,vents:[],enemies:[]};
 s.known.set(key,copy);
}
function marker(ctx,m,p,fill,r=4,shape='circle'){
 if(!p)return;const x=m.ox+p.x/CELL*m.scale,y=m.oy+p.y/CELL*m.scale;
 ctx.fillStyle=fill;ctx.strokeStyle='#111926';ctx.lineWidth=1.5;ctx.beginPath();
 if(shape==='square')ctx.rect(x-r,y-r,r*2,r*2);
 else if(shape==='diamond'){ctx.moveTo(x,y-r-1);ctx.lineTo(x+r+1,y);ctx.lineTo(x,y+r+1);ctx.lineTo(x-r-1,y);ctx.closePath();}
 else ctx.arc(x,y,r,0,Math.PI*2);
 ctx.fill();ctx.stroke();
}
function paintBackground(layout,s,canvas,m){
 const key=[layout.seed,layout.sector,layout.passage,layout.dug?.size,s.geology,canvas.width,canvas.height].join(':');
 if(s.background?.layout===layout&&s.background.key===key)return s.background.canvas;
 const c=document.createElement('canvas');c.width=canvas.width;c.height=canvas.height;const g=c.getContext('2d'),tint=caveStratum(layout.sector).tint;
 g.fillStyle='#111823';g.fillRect(0,0,c.width,c.height);
 const {ox,oy,scale}=m,cols=layout.grid[0].length,rows=layout.grid.length;
 const floor=(x,y)=>{const ch=layout.grid[y]?.[x];return ch&&(!['#','d'].includes(ch)||layout.dug?.has(y*cols+x));};
 for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
  const id=y*cols+x,ch=layout.grid[y][x],open=floor(x,y),px=ox+x*scale,py=oy+y*scale;
  if(open){
   const z=layout.relief.height((x+.5)*64,(y+.5)*64),shade=clamp(Math.round(z*.45),-22,24),mined=layout.dug?.has(id);
   g.fillStyle=mined?'#647266':`rgb(${clamp(72+tint[0]+shade,0,255)},${clamp(82+tint[1]+shade,0,255)},${clamp(92+tint[2]+shade,0,255)})`;g.fillRect(Math.floor(px),Math.floor(py),Math.ceil(scale),Math.ceil(scale));
   g.strokeStyle='#141e2b';g.lineWidth=1.1;g.beginPath();if(!floor(x-1,y)){g.moveTo(px,py);g.lineTo(px,py+scale);}if(!floor(x+1,y)){g.moveTo(px+scale,py);g.lineTo(px+scale,py+scale);}if(!floor(x,y-1)){g.moveTo(px,py);g.lineTo(px+scale,py);}if(!floor(x,y+1)){g.moveTo(px,py+scale);g.lineTo(px+scale,py+scale);}g.stroke();
   if(ch==='h'){g.fillStyle='#b78454';g.fillRect(px+scale*.33,py+scale*.33,scale*.34,scale*.34);}
  }else if(s.geology&&!layout.passage){
   const mineral=caveOreAt(layout,id);if(mineral&&([floor(x-1,y),floor(x+1,y),floor(x,y-1),floor(x,y+1)].some(Boolean)||mineral.grade>=3)){
    g.globalAlpha=.72;g.fillStyle=color(mineral.color);g.fillRect(px+scale*.18,py+scale*.18,scale*.64,scale*.64);g.globalAlpha=1;
   }
  }
 }
 g.strokeStyle='#364355';g.strokeRect(ox,oy,cols*scale,rows*scale);s.background={key,layout,canvas:c};return c;
}
function targetFor(s,data){
 const l=data.layout;
 if(s.target==='up')return l.passage?l.upper:l.exit;
 if(s.target==='down')return l.passage?l.lower:shaftSite(l);
 if(s.target==='lift'&&!l.passage&&data.station&&freightReach(data.station)>=l.sector)return caveFreightSite(l);
 if(typeof s.target==='object')return s.target;
 return null;
}
function updateRoute(scene,s,data){
 if(!data.current){s.route=null;return;}
 const start=viewPosition(scene),target=targetFor(s,data);
 if(!target){s.route=null;s.routeKey='';return;}
 const key=[data.layout.sector,data.layout.passage,Math.floor(start.x/24),Math.floor(start.y/24),Math.round(target.x),Math.round(target.y),data.layout.dug?.size,data.veins.map(v=>v.id).join(',')].join(':');
 if(key!==s.routeKey){s.routeKey=key;s.route=caveNavigationPlan(data.layout,data.veins,start,target);}
}
function paint(scene,s,panel,live){
 const data=selectedData(scene,s,live),l=data.layout,canvas=panel.querySelector('canvas'),ctx=canvas.getContext('2d'),cols=l.grid[0].length,rows=l.grid.length,pad=14,scale=Math.min((canvas.width-pad*2)/cols,(canvas.height-pad*2)/rows),m={scale,ox:(canvas.width-cols*scale)/2,oy:(canvas.height-rows*scale)/2};
 s.mapTransform=m;ctx.drawImage(paintBackground(l,s,canvas,m),0,0);
 const routePoint=p=>[m.ox+p.x/CELL*scale,m.oy+p.y/CELL*scale];
 for(const a of l.annexes??[])marker(ctx,m,a.gate,annexDiscovered(l,a)?'#a6c8a9':'#d99b69',3.3,'square');
 for(const p of data.veins)marker(ctx,m,p,p.sealed?'#ba9c74':'#82b8cf',2.4,'diamond');
 const up=l.passage?l.upper:l.exit,down=l.passage?l.lower:shaftSite(l);
 marker(ctx,m,up,'#efb97e',5,'diamond');if(down)marker(ctx,m,down,l.passage||shaftDiscovered(l,down)?'#95d6c3':'#d99b69',5,'diamond');
 if(!l.passage&&data.station&&freightReach(data.station)>=l.sector){
  const root=caveFreightSite(l);marker(ctx,m,root,'#d9bd75',4,'square');
  if(data.industry){
   const net=caveIndustryNetwork(l,data.industry,data.veins);ctx.lineWidth=2;ctx.strokeStyle=data.station.powered?'#d9bd75':'#7b8490';
   for(const link of net.links){ctx.beginPath();ctx.moveTo(...routePoint(link.a));ctx.lineTo(...routePoint(link.b));ctx.stroke();}
   for(const n of data.industry.nodes??[])marker(ctx,m,n,net.connected.has(n.id)?'#d9bd75':'#65707b',2.7,'square');
   for(const p of data.industry.probes??[])marker(ctx,m,p,'#add5c1',3.5,'square');
   for(const p of data.industry.carriers??[])marker(ctx,m,p,p.count?'#f0d7a1':'#9abac1',3.2);
  }
 }
 if(data.current){
  updateRoute(scene,s,data);
  if(s.route){
   ctx.strokeStyle='#f6d79a';ctx.lineWidth=2.2;ctx.setLineDash([6,4]);ctx.beginPath();s.route.points.forEach((p,i)=>{if(i)ctx.lineTo(...routePoint(p));else ctx.moveTo(...routePoint(p));});ctx.stroke();ctx.setLineDash([]);
   marker(ctx,m,s.route.goal,'#f6d79a',4.2,'diamond');if(s.route.obstruction)marker(ctx,m,s.route.obstruction,'#d48772',5,'diamond');
  }
  for(const e of data.enemies)marker(ctx,m,e,isCaveBoss(e)?'#f59084':'#c47f7f',isCaveBoss(e)?4.2:2.6,isCaveBoss(e)?'diamond':'circle');
  for(const [id,p] of Object.entries(scene.snapshot?.players??{}))if(id!==scene.session?.playerId&&p.connected&&((l.passage&&p.zone==='passage'&&p.passageDepth===l.sector)||(!l.passage&&p.zone==='cave'&&p.caveSector===l.sector)))marker(ctx,m,p,'#c7ade8',4);
  marker(ctx,m,viewPosition(scene),'#f9f1d2',5);
 }
 const opened=knownDepths(scene,s),name=l.passage?'Наклонный переход к пласту '+l.sector:caveStratum(l.sector).name;
 text(panel.querySelector('.survey-title'),('0'+l.sector).slice(-2)+' · '+name);
 text(panel.querySelector('.survey-mode'),data.current?'ТЕКУЩЕЕ ПОЛОЖЕНИЕ':data.live?'СОХРАНЁННАЯ СХЕМА':data.cached?'ПОСЛЕДНЯЯ СХЕМА':'ПЛАН ПО ГЕНЕРАТОРУ');
 for(const b of panel.querySelectorAll('[data-depth]')){const depth=Number(b.dataset.depth);b.classList.toggle('selected',depth===s.selected);b.classList.toggle('visited',opened.has(depth));b.classList.toggle('current',depth===scene.layout.sector);}
 const station=data.station,reachable=station&&!l.passage&&freightReach(station)>=l.sector;
 const global=worldAddress(activeTerrain,l.passage?'passage':'cave',l.sector,data.current?viewPosition(scene):l.exit),surface=worldAddress(activeTerrain,'surface',0,surfaceMouthAnchor(activeTerrain)),altitude=global&&surface?Math.round((global.z-surface.z)/64*10)/10:null;
 text(panel.querySelector('.survey-info'),(altitude!==null?'Отметка: '+altitude+' кл. относительно входа. ':'')+(l.passage?'Физический проход: два открытых выхода.':`Добыто клеток: ${l.dug?.size??0}. ${l.annexes?.length?'Боковые полости: '+l.annexes.filter(a=>annexDiscovered(l,a)).length+'/'+l.annexes.length+'. ':''}${reachable?'Грузовой узел подключён.':'Грузовая линия не достигла пласта.'} ${down&&!shaftDiscovered(l,down)?'Спуск закупорен породой.':''}`));
 const target=targetFor(s,data);
 let message=!data.current?'Выбран другой пласт. Маршрут доступен на текущей глубине.':!target?'Выбери цель или точку на карте.':!s.route?'Нет безопасного пути: проверь стену и залежи.':`Путь · ${Math.round(s.route.length/CELL*10)/10} клеток${s.route.obstruction?' · кристалл перекрывает проход: добудь его':s.route.blocked?' · цель в породе: маршрут до доступной грани':''}`;
 text(panel.querySelector('.survey-route-note'),message);
 for(const b of panel.querySelectorAll('[data-cave-route]')){const mode=b.dataset.caveRoute;b.disabled=!data.current||(mode==='down'&&!down)||(mode==='lift'&&!reachable);b.classList.toggle('selected',s.target===mode);}
 text(panel.querySelector('.survey-geology'),'Геология: '+(s.geology?'видима':'скрыта'));
}
export function updateCaveSurvey(scene,time){
 if(!inCave(scene)){hideCaveSurvey(scene);return;}
 const {panel,toggle}=ensureDom(),s=stateOf(scene),sector=scene.layout.sector;
 toggle.hidden=false;toggle.onclick=()=>{scene.caveSurveyToggle?.();toggle.blur();};
 if(s.current!==sector){s.current=sector;s.selected=sector;s.target='up';s.routeKey='';s.background=null;s.lastPaint=-Infinity;}
 if(scene.inBag&&s.open)close(scene);
 if(!s.open)return;
 if(time-s.lastPaint<180)return;s.lastPaint=time;
 const live=currentData(scene);remember(s,live);paint(scene,s,panel,live);
}
