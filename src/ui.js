import { items,slots,unit,footprints } from './factory.js';
import { gameState as bag } from './world.js';
import { equipmentIcon } from './primitives.js';

const el=id=>document.getElementById(id);
export function setupUI(scene){
  scene.stock={drill:1,belt:20,furnace:1,crate:2,machine:1,turret:2,relay:0};
  scene.selected='drill';
  for(const [i,kind] of slots.entries()){
    const p=unit(kind,0,0);
    const url=equipmentIcon(scene,p);
    for(const id of ['slots','cards']){
      const button=document.createElement('button');
      button.className='slot';
      button.dataset.item=kind;
      button.title=items[kind][0]+' — '+items[kind][2];
      button.innerHTML='<kbd>'+(i+1)+'</kbd><img alt="" src="'+url+'"><small>'+items[kind][0]+'</small><b></b>';
      button.onclick=()=>{
        scene.selected=kind;
        if(id==='slots') scene.select(kind);
        else details();
        scene.updateStatus();
        button.blur();
      };
      el(id).append(button);
    }
  }
  function details(){
    const kind=scene.selected,[name,cost,desc]=items[kind];
    const [w,h]=footprints[kind];
    el('detail').innerHTML='<div><b>'+name+' · '+w+'×'+h+' клетки</b><p>'+desc+'</p></div><div><button id="place">Поставить</button> '+(cost?'<button id="make">Собрать · '+cost+' руды</button>':'')+'</div>';
    el('place').disabled=!scene.stock[kind];
    el('place').onclick=()=>{scene.toggleBag(false);scene.select(kind,true)};
    if(cost){
      el('make').disabled=bag.ore+bag.metal*2<cost;
      el('make').onclick=()=>{
        if(bag.ore+bag.metal*2<cost)return;
        const metal=Math.min(bag.metal,Math.floor(cost/2));
        bag.metal-=metal;
        bag.ore-=cost-metal*2;
        if(bag.ore<0){bag.metal--;bag.ore+=2;}
        scene.stock[kind]++;
        details();
        scene.updateStatus();
      };
    }
  }
  scene.toggleBag=(open=!scene.inBag)=>{
    scene.inBag=open;
    el('shade').hidden=!open;
    if(open){scene.select(false);details();}
    scene.updateStatus();
  };
  el('bag').onclick=()=>{el('bag').blur();scene.toggleBag()};
  el('close').onclick=()=>scene.toggleBag(false);
  el('shade').onclick=e=>{if(e.target===el('shade'))scene.toggleBag(false)};
  scene.refreshUI=()=>{
    el('stats').innerHTML='<span>Жизнь '+scene.health+'</span><span>Ядро '+bag.coreHealth+'</span><span class="ore">Руда '+bag.ore+'</span><b>Слитки '+bag.metal+'</b>';
    el('resources').textContent='Руда '+bag.ore+'  ·  Слитки '+bag.metal+'  ·  Камень '+bag.stone+'  ·  Волокно '+bag.fiber+'  ·  Кристаллы '+bag.crystal;
    for(const button of document.querySelectorAll('.slot')){
      const k=button.dataset.item;
      button.classList.toggle('selected',k===(scene.inBag?scene.selected:scene.building));
      button.classList.toggle('empty',!scene.stock[k]);
      button.querySelector('b').textContent=scene.stock[k];
    }
  };
}
