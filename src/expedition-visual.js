import {surfaceObjective} from './surface-objective.js';
import {gameState} from './world.js';
import {baseRadio,preparationHint,defenseTelemetry} from './expedition-alert.js';
import {shaftSite,shaftDiscovered,MAX_CAVE_SECTOR} from '../shared/simulation/cave-sector.js';
import {PixelBrush} from './pixel-brush.js';
import {lightPool} from './atmosphere.js';
import {sampleSite,technologyOpen} from '../shared/simulation/expedition.js';
import {rocketModuleRecipe,ROCKET_MODULES} from '../shared/simulation/base-services.js';
import {cameraSettings,project} from './projection.js';
import {projectSurface} from '../shared/simulation/terrain.js';
import './expedition-visual.css';

// A world-anchored amber mineral, distinct from the ordinary teal veins.
// Cache the brush geometry and move/reproject only when orbit changes.
export function paintExpeditionSample(scene,state){
  if(state?.stage==='open'&&!scene.sampleVisual)return;
  const site=scene.layout.sector===1?sampleSite(scene.layout):null;
  if(!site)return;
  if(!scene.sampleVisual?.view?.scene){
    const view=scene.add.graphics();
    const light=lightPool(scene,0,0,30,26,0xffbe66,.56,0,'source');
    const g=new PixelBrush(view);
    const shape=(c,pts)=>g.fillStyle(c).fillPoints(pts.map(([x,y])=>({x,y})));
    shape(0x24202a,[[-12,-1],[-9,-8],[-4,-12],[-3,-23],[5,-26],[10,-14],[12,-5],[8,1],[-6,3]]);
    shape(0x784c45,[[-10,-2],[-7,-9],[-3,-9],[2,-1],[-1,1]]);
    shape(0x965538,[[1,-22],[5,-24],[9,-14],[8,-6],[2,-4],[-1,-13]]);
    shape(0xd9914e,[[-2,-21],[4,-23],[6,-13],[1,-6],[-4,-14]]);
    shape(0xffda8c,[[-1,-20],[3,-22],[4,-14],[1,-11],[-1,-14]]);
    shape(0x754350,[[5,-4],[8,-12],[10,-10],[11,-4],[8,0]]);
    g.fillStyle(0xffedb5).fillRect(0,-18,3.2,3.2);
    scene.sampleVisual={view,light,yaw:NaN};
  }
  const {view,light}=scene.sampleVisual;
  const visible=state?.stage==='available';
  if(view.visible!==visible)view.setVisible(visible);
  light.setLightActive(visible);
  if(!visible)return;
  if(scene.sampleVisual.yaw!==cameraSettings.yaw){
    const p=scene.layout.relief.project(site.x,site.y);
    view.setPosition(p.x,p.y).setDepth(10000+p.y+.07);
    light.setPosition(p.x+1,p.y-17).setDepth(view.depth+.05);
    scene.sampleVisual.yaw=cameraSettings.yaw;
  }
}
export function sampleHint(state,id,sector=1,wardenAlive=true){
  switch(state?.stage){
    case 'open':return sector===MAX_CAVE_SECTOR?'Глубокая порода · добыча ценнее, фауна опаснее':'Исследуй породу и естественные проходы; добычу выноси на базу';
    case 'carried':return state.carrier===id?'Образец у тебя • вернись живым к выходу':'Образец несёт союзник • прикрой его';
    case 'delivered':return 'Образец доставлен • J рядом с ядром: установить анализатор';
    case 'installed':return sector===MAX_CAVE_SECTOR?(wardenAlive?'Нижняя глубина • Крушитель колонии и богатые жилы':'Нижняя глубина • добери ресурсы и возвращайся к подъёму'):'Анализатор активен • ищи бирюзовый разлом на карте';
    default:return 'Найди янтарный глубинный образец за второй камерой';
  }
}
export function surfaceExpeditionHUD(scene,state,id,mouth){
  let panel=document.getElementById('expedition-objective');
  if(!panel){panel=document.createElement('aside');panel.id='expedition-objective';panel.setAttribute('aria-live','polite');
    panel.innerHTML='<span class="expedition-kicker">ЭКСПЕДИЦИЯ 01</span><strong><i class="expedition-direction" hidden></i><span class="expedition-title"></span></strong><small></small><small class="expedition-preparation"></small>';document.body.append(panel);
    const vitals=document.getElementById('vitals');if(vitals&&typeof ResizeObserver==='function'){
      const fit=()=>{if(vitals.hidden)return;panel.style.top=(Math.round(vitals.getBoundingClientRect().bottom)+6)+'px';};
      panel._vitalsObserver=new ResizeObserver(fit);panel._vitalsObserver.observe(vitals);fit();
    }}
  const surface=scene.zone===undefined||scene.zone==='surface';
  panel.hidden=!surface||Boolean(scene.inBag)||scene.phase==='lost'||scene.phase==='won'||scene.finished;
  if(panel.hidden)return;
  const title=panel.querySelector('.expedition-title'),direction=panel.querySelector('.expedition-direction'),detail=panel.querySelector('small');
  let head='Найди след глубинного образца',help='Пройди к входу в пещеру; T — спуститься';
  let target=null;
  if(state?.stage==='open'){
    const objective=surfaceObjective({bag:scene.bag??gameState,units:scene.units??[],position:scene.position,mouth,modules:scene.snapshot?.cave?.rocketModules??scene.expedition?.rocketModules??0,research:scene.snapshot?.research??scene.research,oreCells:scene.oreCells??[]});
    head=objective.title;help=objective.detail;target=objective.target;
  }else if(state?.stage==='available'&&scene.position&&mouth){
    target={x:mouth.x+mouth.w/2,y:mouth.y+mouth.h/2};head='Пещера · глубинный образец';help='T у входа';
  }else if(state?.stage==='carried'){head='Экспедиция в процессе';help=sampleHint(state,id);}
  else if(state?.stage==='delivered'){head='Образец на базе';help='J у ядра — установить глубинный анализатор';}
  else if(state?.stage==='installed'){const modules=scene.snapshot?.cave?.rocketModules??scene.expedition?.rocketModules??0;head=modules>=ROCKET_MODULES?'Наземная подготовка завершена':'Подготовка будущей экспедиции · '+modules+'/'+ROCKET_MODULES;help=modules>=ROCKET_MODULES?'Экспедиции и развитие базы продолжаются':'Следующий: '+(rocketModuleRecipe(modules)?.name??'Модуль')+' · разломы открыты';}
  if(direction){
    if(target&&scene.position){
      const a=projectSurface(scene.position.x,scene.position.y),b=projectSurface(target.x,target.y);
      direction.hidden=false;direction.style.transform='rotate('+Math.atan2(b.y-a.y,b.x-a.x)+'rad)';
      help+=' · '+Math.round(Math.hypot(target.x-scene.position.x,target.y-scene.position.y)/32)+' кл.';
    }else direction.hidden=true;
  }
  if(title.textContent!==head)title.textContent=head;if(detail.textContent!==help)detail.textContent=help;
  const note=panel.querySelector('.expedition-preparation'),radio=baseRadio({phase:scene.snapshot?.phase??scene.phase,coreHealth:scene.snapshot?.coreHealth??scene.bag?.coreHealth??gameState.coreHealth,nextWaveIn:scene.snapshot?scene.snapshot.nextWaveAt-scene.snapshot.time:scene.nextWaveIn,hasCore:scene.snapshot?.hasCore??scene.hasCore?.()??true,defenses:scene.defenses??defenseTelemetry(scene.units),raidSignal:scene.snapshot?.cave?.raidSignal??scene.ecology?.raidSignal});
  const content=radio?radio.replace(/^ · /,''):((state?.stage==='available'||state?.stage==='open')?preparationHint(scene.units??[]):'');
  note.hidden=!content;if(note.textContent!==content)note.textContent=content;note.classList.toggle('danger',Boolean(radio));
  panel.dataset.complete=String(state?.stage==='installed');
}
export function hideExpeditionHUD(){const panel=document.getElementById('expedition-objective');if(panel)panel.hidden=true;}

// The depth passage is a fractured opening in the rock, projected on the exact
// terrain. Only the small seam emits light after the analyzer is installed.
export function paintCaveShaft(scene,state){
  const site=shaftSite(scene.layout);if(!shaftDiscovered(scene.layout,site))return;
  if(!scene.shaftVisual?.view?.scene)scene.shaftVisual={view:scene.add.graphics(),light:lightPool(scene,0,0,34,25,0x6abfb6,.28,0,'source'),key:''};
  const {view,light}=scene.shaftVisual,open=technologyOpen(state),key=cameraSettings.yaw+':'+open;
  if(key===scene.shaftVisual.key)return;scene.shaftVisual.key=key;
  const p=scene.layout.relief.project(site.x,site.y),g=new PixelBrush(view.clear().setPosition(p.x,p.y));
  const pt=(x,y,z=0)=>{const a=scene.layout.relief.project(site.x+x,site.y+y,z);return {x:a.x-p.x,y:a.y-p.y};};
  const ring=[[-24,-8],[-15,-19],[-5,-15],[8,-21],[21,-8],[25,3],[15,15],[-1,19],[-16,12],[-26,3]],rim=ring.map(([x,y])=>pt(x,y)),inner=ring.map(([x,y])=>pt(x*.62,y*.58,-2)),deep=ring.map(([x,y])=>pt(x*.54,y*.50,-5));
  g.fillStyle(0x282630).fillPoints(rim);
  for(let i=0;i<rim.length;i++){const j=(i+1)%rim.length;g.fillStyle(i%3===0?0x61535f:i%3===1?0x494654:0x3c3b48).fillPoints([rim[i],rim[j],inner[j],inner[i]]);}
  g.fillStyle(0x12141c).fillPoints(inner);g.fillStyle(0x0d111a).fillPoints(deep);
  for(const [[a,b],[c,d]] of [[[-14,-12],[-6,-8]],[[7,-15],[10,-7]],[[13,9],[7,6]],[[-13,8],[-8,4]]]){
    const u=pt(a,b),v=pt(c,d);g.lineStyle(2,open?0x77c8b7:0x92745c).lineBetween(u.x,u.y,v.x,v.y);
  }
  view.setDepth(10000+p.y-.15);light.setPosition(p.x,p.y-2).setDepth(view.depth+.05);light.setLightActive(open);
}
