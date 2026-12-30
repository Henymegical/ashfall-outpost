import {PixelBrush} from './pixel-brush.js';
import {lightPool} from './atmosphere.js';
import {sampleSite} from '../shared/simulation/expedition.js';
import {cameraSettings,project} from './projection.js';
import {projectSurface} from '../shared/simulation/terrain.js';
import './expedition-visual.css';

// A world-anchored amber mineral, distinct from the ordinary teal veins.
// Cache the brush geometry and move/reproject only when orbit changes.
export function paintExpeditionSample(scene,state){
  const site=sampleSite(scene.layout);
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
export function sampleHint(state,id){
  switch(state?.stage){
    case 'carried':return state.carrier===id?'Образец у тебя • вернись живым к выходу':'Образец несёт союзник • прикрой его';
    case 'delivered':return 'Образец доставлен • J рядом с ядром: установить анализатор';
    case 'installed':return 'Анализатор активен • карта пещеры показывает больше';
    default:return 'Найди янтарный глубинный образец за второй камерой';
  }
}
export function surfaceExpeditionHUD(scene,state,id,mouth){
  let panel=document.getElementById('expedition-objective');
  if(!panel){panel=document.createElement('aside');panel.id='expedition-objective';panel.setAttribute('aria-live','polite');
    panel.innerHTML='<span class="expedition-kicker">ЭКСПЕДИЦИЯ 01</span><strong></strong><small></small>';document.body.append(panel);}
  const surface=scene.zone===undefined||scene.zone==='surface';
  panel.hidden=!surface||Boolean(scene.inBag)||scene.phase==='lost'||scene.phase==='won'||scene.finished;
  if(panel.hidden)return;
  const title=panel.querySelector('strong'),detail=panel.querySelector('small');
  let head='Найди след глубинного образца',help='Пройди к входу в пещеру; T — спуститься';
  if(state?.stage==='available'&&scene.position&&mouth){
    const a=projectSurface(scene.position.x,scene.position.y),b=projectSurface(mouth.x+mouth.w/2,mouth.y+mouth.h/2);
    const dir=['→','↘','↓','↙','←','↖','↑','↗'][((Math.round(Math.atan2(b.y-a.y,b.x-a.x)/(Math.PI/4))%8)+8)%8];
    head=dir+' Пещера · глубинный образец';help=`${Math.round(Math.hypot(mouth.x+mouth.w/2-scene.position.x,mouth.y+mouth.h/2-scene.position.y)/32)} кл. • T у входа`;
  }else if(state?.stage==='carried'){head='Экспедиция в процессе';help=sampleHint(state,id);}
  else if(state?.stage==='delivered'){head='Образец на базе';help='J у ядра — установить глубинный анализатор';}
  else if(state?.stage==='installed'){head='Анализатор установлен';help='Радиус разведки пещеры увеличен';}
  if(title.textContent!==head)title.textContent=head;if(detail.textContent!==help)detail.textContent=help;
  panel.dataset.complete=String(state?.stage==='installed');
}
export function hideExpeditionHUD(){const panel=document.getElementById('expedition-objective');if(panel)panel.hidden=true;}
