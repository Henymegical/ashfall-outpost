import {outputArrow} from '../../src/projection.js';
import { items,slots,unit,footprints,createStock,outputs,rotateOutput,outputLanes } from '../../shared/simulation/factory.js';
import { gameState as soloBag } from './solo-state.js';
import { equipmentIcon } from './primitives.js';
import { resources,resourceKeys,recipes,craftLimit,craft,machineResources,capacity,freeCapacity,acceptsDeposit,
  depositResource,withdrawResource,withdrawAll,totalCargo,STORAGE_CAPACITY,BUFFER_CAPACITY } from '../../shared/simulation/inventory.js';

const el=id=>document.getElementById(id);
function resourceIcon(key){
  const c=document.createElement('canvas');c.width=c.height=24;
  const ctx=c.getContext('2d');
  const poly=(color,points)=>{ctx.fillStyle=color;ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fill()};
  const rock=(x,y,w,h,top,face)=>{
    poly('#292330',[[x,y],[x+w*.25,y-h],[x+w*.75,y-h],[x+w,y],[x+w*.75,y+3],[x+w*.25,y+3]]);
    poly(top,[[x+1,y-1],[x+w*.25+1,y-h+1],[x+w*.75-1,y-h+1],[x+w*.6,y+1]]);
    poly(face,[[x+w*.75-1,y-h+1],[x+w-1,y],[x+w*.75,y+2],[x+w*.6,y+1]]);
  };
  if(key==='ore'){rock(2,17,13,9,'#83b1a0','#476762');rock(11,14,10,7,'#aad4bf','#5d857c')}
  else if(key==='stone'){rock(2,16,14,10,'#b49a91','#6b565d');rock(12,18,10,7,'#8e7880','#574852')}
  else if(key==='metal'){
    poly('#332a31',[[2,12],[13,5],[22,10],[22,15],[11,22],[2,17]]);
    poly('#c59572',[[3,11],[13,6],[21,10],[11,16]]);
    poly('#f2c99e',[[5,11],[13,7],[19,10],[11,14]]);
    poly('#93654f',[[11,16],[21,11],[21,14],[11,20]]);
    poly('#6a4e4b',[[3,12],[11,16],[11,20],[3,16]]);
  }else if(key==='fiber'){
    ctx.strokeStyle='#493646';ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(6,19);ctx.lineTo(15,4);ctx.moveTo(10,20);ctx.lineTo(20,8);ctx.stroke();
    ctx.strokeStyle='#b78475';ctx.lineWidth=2;ctx.stroke();
    for(let i=0;i<3;i++){ctx.fillStyle='#dfb08c';ctx.fillRect(6+i*3,11+i*2,9,2)}
  }else{
    poly('#502f4c',[[3,19],[7,4],[12,8],[17,2],[22,18],[13,22]]);
    poly('#c66f87',[[4,18],[7,5],[11,9],[10,19]]);
    poly('#e7a2a3',[[12,20],[17,3],[20,17]]);
    poly('#8e4668',[[10,19],[11,9],[17,3],[12,20]]);
  }
  return c.toDataURL();
}

export function setupUI(scene, { bag = soloBag, dispatch } = {}){
  scene.stock ??= createStock();
  scene.selected='drill';
  let tab='bag',recipeKind='belt',batch=1,transferAmount=1;
  const icons=Object.fromEntries(slots.map(k=>[k,equipmentIcon(scene,unit(k,0,0))]));
  const resourceIcons=Object.fromEntries(resourceKeys.map(k=>[k,resourceIcon(k)]));
  const image=(src)=>'<img src="'+src+'" alt="">';
  const feedback=msg=>{el('modal-feedback').textContent=msg||'';};
  const action=(type, fields, local, label)=>{
    if(dispatch){dispatch(type,fields,label);return}
    const result=local();
    if(result&&label)feedback(label(result));
    scene.updateStatus();
  };
  const resourceCards=Object.entries(resources).map(([k,name])=>
    '<div class="resource-card">'+image(resourceIcons[k])+'<div><span>'+name+'</span><strong data-bag="'+k+'">0</strong></div></div>').join('');
  el('resources').innerHTML=resourceCards;
  el('slots').replaceChildren();el('cards').replaceChildren();
  for(const [i,kind] of slots.entries()){
    for(const id of ['slots','cards']){
      const button=document.createElement('button');
      button.className='slot';button.dataset.item=kind;button.title=items[kind][0]+' — '+items[kind][2];
      button.innerHTML='<kbd>'+(i+1)+'</kbd>'+image(icons[kind])+'<small>'+items[kind][0]+'</small><b></b>';
      button.onclick=()=>{
        scene.selected=kind;
        if(id==='slots')scene.select(kind);
        else renderStockDetail();
        scene.updateStatus();button.blur();
      };
      el(id).append(button);
    }
  }

  function renderStockDetail(){
    const kind=scene.selected,[name,,desc]=items[kind],[w,h]=footprints[kind];
    el('detail').innerHTML='<div class="stock-description">'+image(icons[kind])+'<div><h3>'+name+' <span class="muted">· '+w+'×'+h+'</span></h3><p>'+desc+'</p></div></div><div class="detail-actions"><button class="primary" id="place">Установить</button>'+(recipes[kind]?'<button id="open-recipe">Рецепт</button>':'')+'</div>';
    el('place').disabled=!scene.stock[kind];
    el('place').onclick=()=>{scene.toggleBag(false);scene.select(kind,true)};
    if(recipes[kind])el('open-recipe').onclick=()=>{recipeKind=kind;showTab('craft')};
  }

  const recipeList=el('recipe-list');
  for(const kind of slots.filter(k=>recipes[k])){
    const recipe=recipes[kind],button=document.createElement('button');
    button.className='recipe-entry';button.dataset.recipe=kind;
    button.innerHTML=image(icons[kind])+'<div><strong>'+items[kind][0]+' <span>×'+recipe.yield+'</span></strong><small>'+Object.entries(recipe.ingredients).map(([k,n])=>resources[k]+' '+n).join(' · ')+'</small></div><span class="recipe-ready"></span>';
    button.onclick=()=>{recipeKind=kind;batch=1;renderRecipe();refreshCraft();feedback('')};
    recipeList.append(button);
  }
  function renderRecipe(){
    const kind=recipeKind,recipe=recipes[kind],name=items[kind][0];
    el('recipe-detail').innerHTML='<div class="recipe-heading">'+image(icons[kind])+'<div><h3>'+name+'</h3><span class="muted">Выход за партию: '+recipe.yield+'</span></div></div><h4>Материалы</h4><div id="ingredients">'+
      Object.entries(recipe.ingredients).map(([k,n])=>'<div class="ingredient" data-ingredient="'+k+'">'+image(resourceIcons[k])+'<span>'+resources[k]+'</span><strong data-need></strong><small data-available></small></div>').join('')+
      '</div><div class="quantity-label">Количество партий</div><div class="quantity-control"><button id="batch-minus" aria-label="Уменьшить количество">−</button><input id="batch" type="number" min="1" max="999" value="'+batch+'" aria-label="Количество партий"><button id="batch-plus" aria-label="Увеличить количество">+</button><button id="batch-max">Макс.</button></div><button id="craft" class="primary craft-button"></button><p class="muted" id="craft-hint"></p>';
    const updateBatch=n=>{batch=Math.max(1,Math.min(999,Math.floor(Number(n)||1)));el('batch').value=batch;refreshCraft()};
    el('batch-minus').onclick=()=>updateBatch(batch-1);
    el('batch-plus').onclick=()=>updateBatch(batch+1);
    el('batch-max').onclick=()=>updateBatch(craftLimit(kind,bag));
    el('batch').oninput=e=>{batch=Math.max(1,Math.min(999,Math.floor(Number(e.target.value)||1)));refreshCraft()};
    el('batch').onchange=e=>updateBatch(e.target.value);
    el('craft').onclick=()=>{
      action('craft',{kind,quantity:batch},()=>craft(kind,batch,bag,scene.stock),
        made=>'Изготовлено: '+name+' ×'+made);
    };
  }
  function refreshCraft(){
    for(const button of recipeList.querySelectorAll('.recipe-entry')){
      const k=button.dataset.recipe,n=craftLimit(k,bag);
      button.classList.toggle('selected',k===recipeKind);
      button.classList.toggle('unavailable',!n);
      button.querySelector('.recipe-ready').textContent=n?'×'+n:'—';
    }
    if(!el('craft'))return;
    const recipe=recipes[recipeKind],max=craftLimit(recipeKind,bag);
    for(const row of el('ingredients').children){
      const key=row.dataset.ingredient,need=recipe.ingredients[key]*batch;
      row.querySelector('[data-need]').textContent=need;
      row.querySelector('[data-available]').textContent='есть '+bag[key];
      row.classList.toggle('missing',bag[key]<need);
    }
    el('batch-minus').disabled=batch<=1;el('batch-plus').disabled=batch>=999;
    el('batch-max').disabled=!max;
    el('craft').disabled=batch>max;
    el('craft').textContent='Изготовить ×'+recipe.yield*batch;
    el('craft-hint').textContent=max?'Доступно партий: '+max:'Недостаточно материалов';
  }

  function showTab(next){
    tab=next;
    el('bag-page').hidden=next!=='bag';
    el('craft-page').hidden=next!=='craft';
    for(const button of el('menu-tabs').querySelectorAll('button')){
      const active=button.dataset.tab===tab;
      button.classList.toggle('selected',active);button.setAttribute('aria-selected',String(active));
    }
    if(next==='bag')renderStockDetail();
    else {batch=1;renderRecipe();refreshCraft();}
    feedback('');
    scene.refreshUI();
  }
  for(const button of el('menu-tabs').querySelectorAll('button'))button.onclick=()=>showTab(button.dataset.tab);
  function modalState(machine){
    el('menu-tabs').hidden=machine;el('resources').hidden=machine;
    el('machine-page').hidden=!machine;
    el('modal-title').textContent=machine?items[scene.openUnit.kind][0]:'Инвентарь';
    el('modal-icon').hidden=!machine;
    if(machine)el('modal-icon').src=icons[scene.openUnit.kind];
    el('modal-subtitle').textContent=machine?'Управление постройкой':'';
    el('modal-footer').textContent=machine?'T / Esc — закрыть · Мир продолжает работать':'I / Esc — закрыть · 1–7 — быстрый выбор построек вне меню';
    el('shade').hidden=false;
    feedback('');
  }
  scene.toggleBag=(open=!scene.inBag)=>{
    scene.openUnit=null;
    scene.inBag=open;
    if(open){modalState(false);scene.select(false);showTab(tab)}
    else {el('shade').hidden=true;document.activeElement?.blur();}
    scene.updateStatus();
  };

  function renderMachine(){
    const p=scene.openUnit;
    el('bag-page').hidden=true;el('craft-page').hidden=true;
    transferAmount=1;
    el('machine-summary').innerHTML='<div class="machine-state"><strong id="machine-state"></strong><small id="machine-info"></small><div class="progress-track"><div id="machine-progress"></div></div></div><div class="machine-actions"><button id="machine-power"></button>'+(outputs.includes(p.kind)?'<button id="machine-output"></button>':'')+'</div>';
    el('machine-power').onclick=()=>action('power',{unitId:p.id},()=>{p.enabled=!p.enabled;scene.refreshPower()});
    if(el('machine-output'))el('machine-output').onclick=()=>action('rotate',{unitId:p.id},()=>{rotateOutput(p);scene.refreshPower()});
    el('transfer-table').innerHTML='<div class="transfer-head"><span>Материал</span><span>Рюкзак</span><span>Перенос</span><span>'+items[p.kind][0]+'</span></div>'+
      machineResources(p).map(k=>'<div class="transfer-row" data-resource="'+k+'"><div class="transfer-name">'+image(resourceIcons[k])+'<div>'+resources[k]+'<small data-role></small></div></div><strong data-player></strong><div class="transfer-buttons"><button data-take title="Забрать в рюкзак" aria-label="Забрать '+resources[k]+'">← Взять</button><button data-put title="Положить в постройку" aria-label="Положить '+resources[k]+'">Положить →</button></div><strong data-machine></strong></div>').join('');
    for(const row of el('transfer-table').querySelectorAll('.transfer-row')){
      const key=row.dataset.resource;
      row.querySelector('[data-take]').onclick=()=>action('transfer',{
        unitId:p.id,direction:'withdraw',resource:key,quantity:transferAmount===Infinity?null:transferAmount,
      },()=>withdrawResource(p,bag,key,transferAmount),n=>'Забрано: '+resources[key]+' ×'+n);
      row.querySelector('[data-put]').onclick=()=>action('transfer',{
        unitId:p.id,direction:'deposit',resource:key,quantity:transferAmount===Infinity?null:transferAmount,
      },()=>depositResource(p,bag,key,transferAmount),n=>'Передано: '+resources[key]+' ×'+n);
    }
    el('transfer-amount').innerHTML='<span>За действие:</span><button data-count="1">1</button><button data-count="5">5</button><button data-count="10">10</button><button data-count="all">Всё</button>';
    for(const button of el('transfer-amount').querySelectorAll('button'))button.onclick=()=>{
      transferAmount=button.dataset.count==='all'?Infinity:Number(button.dataset.count);refreshMachine();
    };
    el('take-all').onclick=()=>action('transfer',{
      unitId:p.id,direction:'withdraw',resource:'all',quantity:null,
    },()=>withdrawAll(p,bag),n=>'Забрано ресурсов: '+n);
    refreshMachine();
  }
  function refreshMachine(){
    const p=scene.openUnit;
    if(!p||!el('machine-state'))return;
    const enabled=p.powered?'В сети':p.enabled?'Нет питания':'Отключено';
    let title=enabled,info='',progress=0;
    if(p.kind==='drill'){
      const active=p.powered&&p.deposit?.reserve>0&&p.ore<BUFFER_CAPACITY;
      title=active?'Добыча руды':p.ore>=BUFFER_CAPACITY?'Выход заполнен':!p.deposit?.reserve?'Залежь истощена':enabled;
      progress=p.elapsed/4000;
      info='Запас под головкой: '+(p.deposit?.reserve??0)+' · цикл 4 с';
    }else if(p.kind==='furnace'){
      title=p.powered&&p.ore>0&&p.metal<BUFFER_CAPACITY?'Переплавка':p.metal>=BUFFER_CAPACITY?'Выход заполнен':p.powered&&!p.ore?'Ожидает руду':enabled;
      progress=p.elapsed/3000;info='1 руда → 1 слиток · цикл 3 с';
    }else{
      title='Заполненность склада';info=totalCargo(p)+' / '+STORAGE_CAPACITY+' ед.';progress=totalCargo(p)/STORAGE_CAPACITY;
    }
    el('machine-state').textContent=title;
    el('machine-info').textContent=info+' · '+enabled;
    el('machine-progress').style.width=Math.max(0,Math.min(100,progress*100))+'%';
    el('machine-power').textContent=p.enabled?'Отключить':'Включить';
    if(el('machine-output'))el('machine-output').textContent='Выход '+outputArrow(p.dir)+' '+(p.portLane+1)+'/'+outputLanes(p)+' · Z';
    for(const row of el('transfer-table').querySelectorAll('.transfer-row')){
      const k=row.dataset.resource;
      row.querySelector('[data-player]').textContent=bag[k]??0;
      row.querySelector('[data-machine]').textContent=(p[k]??0)+(p.kind==='crate'?'':' / '+capacity(p,k));
      row.querySelector('[data-role]').textContent=p.kind==='crate'?'':acceptsDeposit(p,k)?'Вход':'Выход';
      row.querySelector('[data-take]').disabled=!(p[k]>0);
      row.querySelector('[data-put]').hidden=!acceptsDeposit(p,k);
      row.querySelector('[data-put]').disabled=!(bag[k]>0&&freeCapacity(p,k)>0);
    }
    for(const button of el('transfer-amount').querySelectorAll('button')){
      button.classList.toggle('selected',button.dataset.count===(transferAmount===Infinity?'all':String(transferAmount)));
    }
    el('take-all').disabled=!totalCargo(p);
  }
  scene.openMachine=p=>{
    scene.openUnit=p;scene.inBag=true;
    scene.select(false);modalState(true);renderMachine();scene.updateStatus();
  };
  el('bag').onclick=()=>{el('bag').blur();scene.toggleBag()};
  el('close').onclick=()=>scene.toggleBag(false);
  el('shade').onclick=e=>{if(e.target===el('shade'))scene.toggleBag(false)};
  scene.refreshUI=()=>{
    el('stats').innerHTML='<span>Жизнь '+scene.health+'</span><span>Ядро '+bag.coreHealth+'</span><span class="ore">Руда '+bag.ore+'</span><b>Слитки '+bag.metal+'</b>';
    for(const node of el('resources').querySelectorAll('[data-bag]'))node.textContent=bag[node.dataset.bag]??0;
    for(const button of document.querySelectorAll('.slot')){
      const k=button.dataset.item,count=scene.stock[k]??0;
      button.classList.toggle('selected',k===(scene.inBag&&!scene.openUnit?scene.selected:scene.building));
      button.classList.toggle('empty',count===0);
      button.querySelector('b').textContent=count;
    }
    if(el('place'))el('place').disabled=!scene.stock[scene.selected];
    if(scene.openUnit)refreshMachine();
    else if(scene.inBag&&tab==='craft')refreshCraft();
  };
}
