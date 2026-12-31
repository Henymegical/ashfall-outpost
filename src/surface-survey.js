import {dockKey} from '../shared/simulation/surface-transport.js';
import {MATERIALS} from '../shared/simulation/materials.js';
import {surveyGrid,fullSurfaceSurvey,revealSurvey,surfaceSurveyRange,revealBeaconCoverage} from './surface-survey-state.js';
import {activeTerrain,terrainOverviewHeight,projectSurface} from '../shared/simulation/terrain.js';
import {surfaceLocation,SITE_NAMES} from '../shared/simulation/surface-ecology.js';
import {WIDTH,HEIGHT} from '../shared/simulation/world.js';
import './surface-survey.css';
const CELL=64;
const siteColors={grove:'#92c8a9',basalt:'#e0a77c',shard:'#ba97e7',basin:'#84cbd9',spire:'#d7c2ef',marsh:'#b3d58c'};
function createPanel(){
 let panel=document.getElementById('surface-survey');if(panel)return panel;
 panel=document.createElement('aside');panel.id='surface-survey';panel.hidden=true;panel.setAttribute('aria-label','Разведывательная карта');
 panel.innerHTML='<header><div><span>ПОЛЕВАЯ КАРТОГРАФИЯ</span><strong>Поверхность</strong></div><button type="button" title="Закрыть карту" aria-label="Закрыть карту">×</button></header><div class="survey-modes"><button data-survey-mode="world">Континент</button><button data-survey-mode="region">Район</button><button data-survey-mode="local">Поблизости</button><button class="survey-clear">Снять метку</button><a class="sphere-preview" target="_blank" rel="noopener" href="/sphere.html">Сфера · тест</a></div><canvas width="420" height="340"></canvas><div class="survey-legend"><span><i style="background:#ffbc83"></i> База</span><span><i style="background:#95dfd1"></i> Пещера</span><span><i style="background:#f5eedb"></i> Игрок</span><span><i style="background:#b66e63"></i> Гематит</span><span><i style="background:#b97856"></i> Куприт</span><span><i style="background:#b6d5ca"></i> Кварц</span><span><i style="background:#d9af80"></i> Терминал</span></div><div class="survey-summary"></div><small>Полная карта поверхности · M — закрыть</small>';
 document.body.append(panel);return panel;
}
function makeMapButton(){
 let button=document.getElementById('surface-survey-toggle');if(button)return button;
 button=document.createElement('button');button.id='surface-survey-toggle';button.type='button';button.textContent='Карта M';button.setAttribute('aria-pressed','false');
 const world=document.getElementById('world');if(world)world.after(button);else document.getElementById('right')?.prepend(button);
 return button;
}
function ensure(scene){
 const epoch=scene.snapshot?.epoch??0,key=`${activeTerrain.seed}:${epoch}`,size=surveyGrid(WIDTH,HEIGHT);
 if(scene.surfaceSurvey?.key===key)return scene.surfaceSurvey;
 const visited=fullSurfaceSurvey(size.cols,size.rows);
 return scene.surfaceSurvey={key,...size,visited,open:false,lastCell:'',lastPaint:-Infinity,terrain:null,mode:'world',view:null,waypoint:null};
}
export function initSurfaceSurvey(scene){
 const panel=createPanel(),button=makeMapButton();
 panel.querySelector('.sphere-preview').href='/sphere.html?seed='+(activeTerrain.seed??10000);
 const toggle=()=>{
  if(scene.inBag||scene.position===undefined||scene.zone&&scene.zone!=='surface'||scene.caveEnteredAt!=null)return;
  const survey=ensure(scene);survey.open=!survey.open;panel.hidden=!survey.open;button.setAttribute('aria-pressed',String(survey.open));survey.lastPaint=-Infinity;
 };
 button.onclick=()=>{toggle();button.blur();};panel.querySelector('button').onclick=()=>{const s=ensure(scene);s.open=false;panel.hidden=true;button.setAttribute('aria-pressed','false');};
 for(const btn of panel.querySelectorAll('[data-survey-mode]'))btn.onclick=()=>{const s=ensure(scene);s.mode=btn.dataset.surveyMode;s.view=null;s.terrain=null;s.lastPaint=-Infinity;};
 panel.querySelector('.survey-clear').onclick=()=>{const s=ensure(scene);s.waypoint=null;s.lastPaint=-Infinity;};
 panel.querySelector('canvas').onclick=e=>{const s=ensure(scene),m=s.transform;if(!m)return;const r=e.currentTarget.getBoundingClientRect(),x=(e.clientX-r.left)*e.currentTarget.width/r.width,y=(e.clientY-r.top)*e.currentTarget.height/r.height;
  const p={x:m.x+(x-m.ox)/m.scale*m.cell,y:m.y+(y-m.oy)/m.scale*m.cell};if(p.x<0||p.y<0||p.x>WIDTH||p.y>HEIGHT)return;s.waypoint=p;s.lastPaint=-Infinity;};
 const onKey=(event)=>{if(!event.repeat&&!event.target?.closest?.('input,textarea,[contenteditable=true]'))toggle();};
 scene.input.keyboard.on('keydown-M',onKey);scene.events.once('shutdown',()=>{scene.input.keyboard.off('keydown-M',onKey);hideSurfaceSurvey(scene);});
}
export function hideSurfaceSurvey(scene){
 const button=document.getElementById('surface-survey-toggle'),panel=document.getElementById('surface-survey');
 if(scene?.surfaceSurvey)scene.surfaceSurvey.open=false;if(panel)panel.hidden=true;const waypoint=document.getElementById('surface-waypoint');if(waypoint)waypoint.hidden=true;if(button){button.hidden=true;button.setAttribute('aria-pressed','false');}
}
function overviewView(scene,survey){
 const p=scene.motion?.position??scene.position,mode=survey.mode??'world';
 if(mode==='world')return {x:0,y:0,width:WIDTH,height:HEIGHT,cell:survey.cell??64,cols:survey.cols,rows:survey.rows,key:'world'};
 const cell=mode==='region'?64:32,span=mode==='region'?8192:2048,width=Math.min(WIDTH,span),height=Math.min(HEIGHT,span),old=survey.view,bound=span*.22;
 if(old?.mode===mode&&p.x>=old.x+bound&&p.x<=old.x+width-bound&&p.y>=old.y+bound&&p.y<=old.y+height-bound)return old;
 const x=Math.max(0,Math.min(WIDTH-width,Math.round((p.x-width/2)/(cell*8))*cell*8)),y=Math.max(0,Math.min(HEIGHT-height,Math.round((p.y-height/2)/(cell*8))*cell*8));
 return survey.view={x,y,width,height,cell,cols:Math.ceil(width/cell),rows:Math.ceil(height/cell),mode,key:mode+':'+x+':'+y};
}
function paint(scene,survey){
 const panel=createPanel(),ctx=panel.querySelector('canvas').getContext('2d'),width=ctx.canvas.width,height=ctx.canvas.height,view=overviewView(scene,survey);
 const pad=8,scale=Math.min((width-2*pad)/view.cols,(height-2*pad)/view.rows),ox=(width-view.cols*scale)/2,oy=(height-view.rows*scale)/2;
 const x=p=>ox+(p.x-view.x)/view.cell*scale,y=p=>oy+(p.y-view.y)/view.cell*scale,inside=p=>p&&p.x>=view.x&&p.x<=view.x+view.width&&p.y>=view.y&&p.y<=view.y+view.height;
 survey.transform={...view,scale,ox,oy};
 ctx.clearRect(0,0,width,height);ctx.fillStyle='#111822';ctx.fillRect(0,0,width,height);
 if(survey.terrain?.key!==view.key){
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;const background=canvas.getContext('2d');
  background.fillStyle='#111822';background.fillRect(0,0,width,height);
  for(let row=0;row<view.rows;row++)for(let col=0;col<view.cols;col++){
   const wx=view.x+(col+.5)*view.cell,wy=view.y+(row+.5)*view.cell,id=Math.floor(wy/(survey.cell??64))*survey.cols+Math.floor(wx/(survey.cell??64));
   if(!survey.visited.has(id))continue;
   const z=terrainOverviewHeight(wx,wy),q=Math.max(-27,Math.min(36,z*.3));background.fillStyle=`rgb(${Math.round(53+q)},${Math.round(66+q*.5)},${Math.round(78+q*.25)})`;
   background.fillRect(Math.floor(ox+col*scale),Math.floor(oy+row*scale),Math.ceil(scale),Math.ceil(scale));
  }
  survey.terrain={key:view.key,canvas};
 }
 ctx.drawImage(survey.terrain.canvas,0,0);
 ctx.strokeStyle='#536375';ctx.lineWidth=1;ctx.strokeRect(ox,oy,view.cols*scale,view.rows*scale);
 const marker=(p,color,label,size=3)=>{if(!inside(p))return;ctx.fillStyle=color;ctx.beginPath();ctx.arc(x(p),y(p),size,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#17212a';ctx.stroke();if(label){ctx.font='10px system-ui';ctx.fillStyle=color;ctx.fillText(label,Math.min(width-65,x(p)+5),Math.max(12,y(p)-4));}};
 const docks=(scene.units??[]).filter(p=>p.kind==='dock'&&p.hp>0),dockByKey=new Map(docks.map(p=>[dockKey(p),p])),center=p=>({x:p.x+p.w/2,y:p.y+p.h/2});
 if(docks.length){
  ctx.save();ctx.beginPath();ctx.rect(ox,oy,view.cols*scale,view.rows*scale);ctx.clip();ctx.setLineDash([4,3]);ctx.lineWidth=1;ctx.strokeStyle='#c9a47799';
  for(const d of docks){const dest=dockByKey.get(d.routeTo);if(!dest)continue;const a=center(d),b=center(dest);ctx.beginPath();ctx.moveTo(x(a),y(a));ctx.lineTo(x(b),y(b));ctx.stroke();}
  ctx.restore();
  for(const d of docks)marker(center(d),'#d9af80',view.mode==='local'||Math.hypot(d.x-scene.position.x,d.y-scene.position.y)<1800?'Терминал':'',3);
  for(const c of (scene.snapshot?.surfaceTransport??scene.surfaceTransport)?.carriers??[])marker(c,c.count?'#a6e0d1':'#9aa9be',view.mode==='local'&&c.count?(MATERIALS[c.resource]?.short??'Груз')+' ×'+c.count:'',2.4);
 }
 for(const mast of scene.units??[])if(mast.kind==='beacon'&&mast.powered&&mast.hp>0)marker({x:mast.x+mast.w/2,y:mast.y+mast.h/2},'#c5e0b0','Маяк',3);
 const core=scene.units?.find(u=>u.kind==='relay');if(core)marker({x:core.x+core.w/2,y:core.y+core.h/2},'#ffbc83','База',4);
 const mouth=activeTerrain.mouth;marker({x:mouth.x+mouth.w/2,y:mouth.y+mouth.h/2},'#95dfd1','Пещера',4);
 let found=0;
 for(const site of activeTerrain.frontier?.sites??[]){const id=Math.floor(site.y/(survey.cell??64))*survey.cols+Math.floor(site.x/(survey.cell??64));if(!survey.visited.has(id))continue;found++;const find=(scene.snapshot?.cave?.surfaceFinds??scene.surfaceFinds)?.find(f=>f.site===site.id);marker(site,find?.collected?'#647d80':siteColors[site.kind],view.mode==='local'||Math.hypot(site.x-scene.position.x,site.y-scene.position.y)<1800?SITE_NAMES[site.kind]?.split(' ')[0]:'',site.far?2.2:3);}
 // At useful map scales mark the actual mineral-bearing physical fields.
 // The global overview stays legible instead of covering it in 900 dots.
 if(view.mode!=='world')for(const d of activeTerrain.remoteDeposits??[]){
   if(!d.mineral||d.mineral==='ore'||!MATERIALS[d.mineral])continue;
   const p={x:d.x+d.w/2,y:d.y+d.h/2},id=Math.floor(p.y/(survey.cell??64))*survey.cols+Math.floor(p.x/(survey.cell??64));
   if(!survey.visited.has(id)||!inside(p))continue;
   marker(p,'#'+MATERIALS[d.mineral].color.toString(16).padStart(6,'0'),view.mode==='local'||Math.hypot(p.x-scene.position.x,p.y-scene.position.y)<1800?MATERIALS[d.mineral].short:'',3.3);
 }
 if(scene.snapshot)for(const [id,p] of Object.entries(scene.snapshot.players))if(id!==scene.session?.playerId&&p.connected&&p.zone==='surface')marker(p,'#e1aae4','',3);
 for(const h of (scene.snapshot?.cave?.surfaceHazards??scene.surfaceHazards??[]))marker(h,'#d7ae91','',2);
 for(const e of (scene.snapshot?Object.values(scene.snapshot.enemies):scene.enemies??[]))marker(e,e.raid===false?'#dca685':'#ef8272','',e.raid===false?1.8:2.5);
 const player=scene.motion?.position??scene.position;
 if(survey.waypoint){
  ctx.save();ctx.beginPath();ctx.rect(ox,oy,view.cols*scale,view.rows*scale);ctx.clip();ctx.beginPath();ctx.setLineDash([4,3]);ctx.strokeStyle='#f6d79a';ctx.lineWidth=1.5;ctx.moveTo(x(player),y(player));ctx.lineTo(x(survey.waypoint),y(survey.waypoint));ctx.stroke();ctx.restore();marker(survey.waypoint,'#f6d79a','Метка',4);
 }
 marker(player,'#f5eedb','',4);
 for(const btn of panel.querySelectorAll('[data-survey-mode]'))btn.classList.toggle('selected',btn.dataset.surveyMode===survey.mode);
 const location=surfaceLocation(activeTerrain,scene.position),summary=`${WIDTH.toLocaleString('ru-RU')} × ${HEIGHT.toLocaleString('ru-RU')} · ${survey.mode==='world'?'Весь континент':'Вид '+view.width.toLocaleString('ru-RU')} · открыто 100% · участков ${found}${location?' · '+SITE_NAMES[location.kind]:''}`;
 if(panel.querySelector('.survey-summary').textContent!==summary)panel.querySelector('.survey-summary').textContent=summary;
}
function updateWaypoint(scene,survey){
 let panel=document.getElementById('surface-waypoint');
 if(!panel){panel=document.createElement('div');panel.id='surface-waypoint';panel.hidden=true;panel.innerHTML='<i>➤</i><span></span>';document.body.append(panel);}
 const target=survey.waypoint,p=scene.motion?.position??scene.position;
 if(!target||survey.open||scene.inBag){panel.hidden=true;return;}
 const a=projectSurface(p.x,p.y),b=projectSurface(target.x,target.y);
 panel.hidden=false;panel.querySelector('i').style.transform='rotate('+Math.atan2(b.y-a.y,b.x-a.x)+'rad)';
 const label='Метка · '+Math.round(Math.hypot(target.x-p.x,target.y-p.y)/32)+' кл.',el=panel.querySelector('span');if(el.textContent!==label)el.textContent=label;
}
export function updateSurfaceSurvey(scene,time){
 const survey=ensure(scene),panel=createPanel(),button=makeMapButton();
 if(button.hidden)button.hidden=false;const visible=survey.open&&!scene.inBag;if(panel.hidden===visible)panel.hidden=!visible;const pressed=String(visible);if(button.getAttribute('aria-pressed')!==pressed)button.setAttribute('aria-pressed',pressed);
 const CELL=survey.cell??64,p=scene.motion?.position??scene.position,range=surfaceSurveyRange(scene.snapshot?.cave?.scanner??scene.expedition?.scanner,scene.snapshot?.cave?.expedition?.stage??scene.expedition?.sample?.stage),cell=Math.floor(p.x/CELL)+':'+Math.floor(p.y/CELL)+':'+range;
 if(cell!==survey.lastCell){survey.lastCell=cell;survey.range=range;revealSurvey(survey.visited,p,survey.cols,survey.rows,range,CELL);survey.lastPaint=-Infinity;}
 const beaconKey=(scene.units??[]).filter(u=>u.kind==='beacon'&&u.powered&&u.hp>0).map(u=>u.x+':'+u.y).join(',');if(beaconKey!==survey.beaconKey){survey.beaconKey=beaconKey;if(revealBeaconCoverage(survey.visited,scene.units,survey.cols,survey.rows,CELL))survey.lastPaint=-Infinity;}
 if(survey.open&&!scene.inBag&&time-survey.lastPaint>160){paint(scene,survey);survey.lastPaint=time;}updateWaypoint(scene,survey);
}
