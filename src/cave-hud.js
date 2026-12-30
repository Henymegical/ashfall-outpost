import {MATERIALS} from '../shared/simulation/materials.js';
import {MAX_GEAR_LEVEL} from '../shared/simulation/expedition-gear.js';
import './cave-hud.css';
const keys=['stone','crystal','hematite','cuprite','resonite','cassiterite','sulfur','membrane','medgel'];
const text=(el,v)=>{const s=String(v??'');if(el.textContent!==s)el.textContent=s;};
const shown=(el,on)=>{if(el.hidden===Boolean(on))el.hidden=!on;};
function build(){
 let panel=document.getElementById('cave-hud');if(panel)return panel;
 panel=document.createElement('aside');panel.id='cave-hud';panel.hidden=true;panel.setAttribute('aria-label','Состояние экспедиции');
 panel.innerHTML='<header><div><span class="cave-kicker"></span><strong class="cave-title"></strong></div><div class="cave-health"><small>ЗДОРОВЬЕ</small><strong></strong><div><i></i></div></div></header><section class="cave-gear"></section><div class="cave-radio"></div><section class="cave-cargo" aria-label="Добыча"></section><section class="cave-instruction"><span></span><strong></strong><small></small></section><div class="cave-passage-progress"><i></i></div><footer></footer>';
 for(const k of keys){
  const node=document.createElement('div');node.className='cave-chip';node.dataset.resource=k;
  const swatch=document.createElement('i');swatch.style.setProperty('--mineral','#'+MATERIALS[k].color.toString(16).padStart(6,'0'));
  const name=document.createElement('span');name.textContent=MATERIALS[k].short;const count=document.createElement('b');
  node.append(swatch,name,count);panel.querySelector('.cave-cargo').append(node);
 }
 document.body.append(panel);return panel;
}
export function hideCaveHud(){const panel=document.getElementById('cave-hud');if(panel)panel.hidden=true;}
export function updateCaveHud({title,depth,health,gear,bag={},radio='',hint='',guidance='',encounter='',passage=null}){
 const panel=build();panel.hidden=false;panel.classList.toggle('transit',Boolean(passage));
 text(panel.querySelector('.cave-kicker'),passage?'НАКЛОННЫЙ ПЕРЕХОД':'ГЛУБИНА '+String(depth??1).padStart(2,'0')+' · ЭКСПЕДИЦИЯ');
 text(panel.querySelector('.cave-title'),title);
 const hp=panel.querySelector('.cave-health'),value=panel.querySelector('.cave-health strong'),fill=panel.querySelector('.cave-health i');
 const showHealth=Number.isFinite(health);shown(hp,showHealth);
 if(showHealth){text(value,health);fill.style.width=Math.max(0,Math.min(100,health))+'%';hp.dataset.warning=health<40?'critical':health<70?'low':'safe';}
 const equipment=panel.querySelector('.cave-gear');shown(equipment,!passage&&Boolean(gear?.suit||gear?.cutter));text(equipment,'Костюм '+(gear?.suit??0)+'/'+MAX_GEAR_LEVEL+' · резак '+(gear?.cutter??0)+'/'+MAX_GEAR_LEVEL);
 const signal=panel.querySelector('.cave-radio');shown(signal,Boolean(radio));text(signal,radio.replace(/^\s*[·—]\s*/,''));
 const cargo=panel.querySelector('.cave-cargo');shown(cargo,!passage);
 if(!passage)for(const chip of cargo.children){const k=chip.dataset.resource,count=bag[k]??0;text(chip.querySelector('b'),count);chip.classList.toggle('empty',count===0);}
 const instruction=panel.querySelector('.cave-instruction');text(instruction.querySelector('span'),passage?'НАВИГАЦИЯ':'ВЗАИМОДЕЙСТВИЕ');text(instruction.querySelector('strong'),hint);text(instruction.querySelector('small'),guidance);shown(instruction.querySelector('small'),Boolean(guidance));
 const progress=panel.querySelector('.cave-passage-progress');shown(progress,Boolean(passage));progress.querySelector('i').style.width=(passage?Math.max(0,Math.min(1,passage.progress))*100:0)+'%';
 const footer=panel.querySelector('footer');shown(footer,Boolean(encounter));text(footer,encounter);
 return panel;
}
