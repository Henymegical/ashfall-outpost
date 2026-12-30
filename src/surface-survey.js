import {surveyGrid,fullSurfaceSurvey,revealSurvey,surfaceSurveyRange,revealBeaconCoverage} from './surface-survey-state.js';
import {activeTerrain,terrainHeight} from '../shared/simulation/terrain.js';
import {surfaceLocation,SITE_NAMES} from '../shared/simulation/surface-ecology.js';
import {WIDTH,HEIGHT} from '../shared/simulation/world.js';
import './surface-survey.css';
const CELL=64;
const siteColors={grove:'#92c8a9',basalt:'#e0a77c',shard:'#ba97e7',basin:'#84cbd9',spire:'#d7c2ef',marsh:'#b3d58c'};
function createPanel(){
 let panel=document.getElementById('surface-survey');if(panel)return panel;
 panel=document.createElement('aside');panel.id='surface-survey';panel.hidden=true;panel.setAttribute('aria-label','Разведывательная карта');
 panel.innerHTML='<header><div><span>ПОЛЕВАЯ КАРТОГРАФИЯ</span><strong>Поверхность</strong></div><button type="button" title="Закрыть карту" aria-label="Закрыть карту">×</button></header><canvas width="280" height="230"></canvas><div class="survey-legend"><span><i style="background:#ffbc83"></i> База</span><span><i style="background:#95dfd1"></i> Пещера</span><span><i style="background:#f5eedb"></i> Игрок</span></div><div class="survey-summary"></div><small>Полная карта поверхности · M — закрыть</small>';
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
 return scene.surfaceSurvey={key,...size,visited,open:false,lastCell:'',lastPaint:-Infinity,terrain:null};
}
export function initSurfaceSurvey(scene){
 const panel=createPanel(),button=makeMapButton();
 const toggle=()=>{
  if(scene.inBag||scene.position===undefined||scene.zone&&scene.zone!=='surface'||scene.caveEnteredAt!=null)return;
  const survey=ensure(scene);survey.open=!survey.open;panel.hidden=!survey.open;button.setAttribute('aria-pressed',String(survey.open));survey.lastPaint=-Infinity;
 };
 button.onclick=()=>{toggle();button.blur();};panel.querySelector('button').onclick=()=>{const s=ensure(scene);s.open=false;panel.hidden=true;button.setAttribute('aria-pressed','false');};
 const onKey=(event)=>{if(!event.repeat&&!event.target?.closest?.('input,textarea,[contenteditable=true]'))toggle();};
 scene.input.keyboard.on('keydown-M',onKey);scene.events.once('shutdown',()=>{scene.input.keyboard.off('keydown-M',onKey);hideSurfaceSurvey(scene);});
}
export function hideSurfaceSurvey(scene){
 const button=document.getElementById('surface-survey-toggle'),panel=document.getElementById('surface-survey');
 if(scene?.surfaceSurvey)scene.surfaceSurvey.open=false;if(panel)panel.hidden=true;if(button){button.hidden=true;button.setAttribute('aria-pressed','false');}
}
function paint(scene,survey){
 const panel=createPanel(),ctx=panel.querySelector('canvas').getContext('2d'),width=ctx.canvas.width,height=ctx.canvas.height;
 const pad=8,scale=Math.min((width-2*pad)/survey.cols,(height-2*pad)/survey.rows),ox=(width-survey.cols*scale)/2,oy=(height-survey.rows*scale)/2;
 const x=p=>ox+p.x/CELL*scale,y=p=>oy+p.y/CELL*scale;
 ctx.clearRect(0,0,width,height);ctx.fillStyle='#111822';ctx.fillRect(0,0,width,height);
 if(!survey.terrain){
  survey.terrain=document.createElement('canvas');survey.terrain.width=width;survey.terrain.height=height;
  const background=survey.terrain.getContext('2d');
  for(const id of survey.visited){const col=id%survey.cols,row=Math.floor(id/survey.cols),z=terrainHeight((col+.5)*CELL,(row+.5)*CELL);
   const q=Math.max(-20,Math.min(25,z*.3));background.fillStyle=`rgb(${Math.round(53+q)},${Math.round(66+q*.5)},${Math.round(78+q*.25)})`;
   background.fillRect(Math.floor(ox+col*scale),Math.floor(oy+row*scale),Math.ceil(scale),Math.ceil(scale));
  }
 }
 ctx.drawImage(survey.terrain,0,0);
 ctx.strokeStyle='#536375';ctx.lineWidth=1;ctx.strokeRect(ox,oy,survey.cols*scale,survey.rows*scale);
 const marker=(p,color,label,size=3)=>{if(!p)return;ctx.fillStyle=color;ctx.beginPath();ctx.arc(x(p),y(p),size,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#17212a';ctx.stroke();if(label){ctx.font='10px system-ui';ctx.fillStyle=color;ctx.fillText(label,Math.min(width-55,x(p)+5),Math.max(12,y(p)-4));}};
 for(const mast of scene.units??[])if(mast.kind==='beacon'&&mast.powered&&mast.hp>0)marker({x:mast.x+mast.w/2,y:mast.y+mast.h/2},'#c5e0b0','Маяк',3);
 const core=scene.units?.find(u=>u.kind==='relay');if(core)marker({x:core.x+core.w/2,y:core.y+core.h/2},'#ffbc83','База',4);
 const mouth=activeTerrain.mouth;marker({x:mouth.x+mouth.w/2,y:mouth.y+mouth.h/2},'#95dfd1','Пещера',4);
 let found=0;
 for(const site of activeTerrain.frontier?.sites??[]){const id=Math.floor(site.y/CELL)*survey.cols+Math.floor(site.x/CELL);if(!survey.visited.has(id))continue;found++;const find=(scene.snapshot?.cave?.surfaceFinds??scene.surfaceFinds)?.find(f=>f.site===site.id);marker(site,find?.collected?'#647d80':siteColors[site.kind],Math.hypot(site.x-scene.position.x,site.y-scene.position.y)<1800?SITE_NAMES[site.kind]?.split(' ')[0]:'',site.far?2.2:3);}
 if(scene.snapshot)for(const [id,p] of Object.entries(scene.snapshot.players))if(id!==scene.session?.playerId&&p.connected&&p.zone==='surface')marker(p,'#e1aae4','',3);
 for(const h of (scene.snapshot?.cave?.surfaceHazards??scene.surfaceHazards??[])){const id=Math.floor(h.y/CELL)*survey.cols+Math.floor(h.x/CELL);if(survey.visited.has(id))marker(h,'#d7ae91','',2);}
 for(const e of (scene.snapshot?Object.values(scene.snapshot.enemies):scene.enemies??[])){
  const id=Math.floor(e.y/CELL)*survey.cols+Math.floor(e.x/CELL);if(survey.visited.has(id))marker(e,e.raid===false?'#dca685':'#ef8272','',e.raid===false?1.8:2.5);
 }
 marker(scene.motion?.position??scene.position,'#f5eedb','',4);
 const location=surfaceLocation(activeTerrain,scene.position),summary=`Разведано ${Math.round(survey.visited.size/(survey.cols*survey.rows)*100)}% · участков ${found}/${activeTerrain.frontier?.sites.length??0}${location?' · '+SITE_NAMES[location.kind]:''}${survey.range>4.5?' · Сканер+':''}`;
 if(panel.querySelector('.survey-summary').textContent!==summary)panel.querySelector('.survey-summary').textContent=summary;
}
export function updateSurfaceSurvey(scene,time){
 const survey=ensure(scene),panel=createPanel(),button=makeMapButton();
 if(button.hidden)button.hidden=false;const visible=survey.open&&!scene.inBag;if(panel.hidden===visible)panel.hidden=!visible;const pressed=String(visible);if(button.getAttribute('aria-pressed')!==pressed)button.setAttribute('aria-pressed',pressed);
 const p=scene.motion?.position??scene.position,range=surfaceSurveyRange(scene.snapshot?.cave?.scanner??scene.expedition?.scanner,scene.snapshot?.cave?.expedition?.stage??scene.expedition?.sample?.stage),cell=Math.floor(p.x/CELL)+':'+Math.floor(p.y/CELL)+':'+range;
 if(cell!==survey.lastCell){survey.lastCell=cell;survey.range=range;revealSurvey(survey.visited,p,survey.cols,survey.rows,range);survey.lastPaint=-Infinity;}
 const beaconKey=(scene.units??[]).filter(u=>u.kind==='beacon'&&u.powered&&u.hp>0).map(u=>u.x+':'+u.y).join(',');if(beaconKey!==survey.beaconKey){survey.beaconKey=beaconKey;if(revealBeaconCoverage(survey.visited,scene.units,survey.cols,survey.rows))survey.lastPaint=-Infinity;}
 if(survey.open&&!scene.inBag&&time-survey.lastPaint>160){paint(scene,survey);survey.lastPaint=time;}
}
