import {VOLUME_MISSION_STAGES,VOLUME_MISSION_COUNTDOWN_MS,missionStateOf,volumeMissionStageStatus,volumeMissionYardUnlocked,volumeMissionReadiness} from '../shared/simulation/volume-mission-yard.js';
import {volumeHaulUnlocked} from '../shared/simulation/volume-haul-match.js';
import {VOLUME_FIELD_GEAR,volumeFieldGearState} from '../shared/simulation/volume-field-gear.js';
import {volumeProgrammeStages,volumeSteelUnlocked} from '../shared/simulation/volume-programme.js';
import {VOLUME_DRILL_MATERIALS} from '../shared/simulation/materials.js';
import {dockKey,dockRange,dockMaterials,configureDockRoute,DOCK_STAGE} from '../shared/simulation/surface-transport.js';
import {surfaceRawMaterials} from '../shared/simulation/surface-geology.js';
import {freightUpgradeRecipe,freightReach} from '../shared/simulation/freight.js';
import {MAX_CAVE_SECTOR} from '../shared/simulation/cave-sector.js';
import {MATERIALS,MATERIAL_GROUPS,smeltingRecipes,smeltingPlan,assemblyRecipes,VOLUME_STRUCTURAL_OPERATIONS,volumeFurnaceMode,setAssemblyProcess} from '../shared/simulation/materials.js';
import {journalState} from './expedition-journal.js';
import {researchRequirements} from '../shared/simulation/ground-research.js';
import {GEAR_UPGRADES,gearRecipe,createGear,MAX_GEAR_LEVEL} from '../shared/simulation/expedition-gear.js';
import {outputArrow} from './projection.js';
import {items,slots,unit,createStock,outputs,rotateOutput,outputLanes,volumeBuildAvailable} from './factory.js';
import {CELL,gameState as soloBag} from './world.js';
import {equipmentIcon} from './primitives.js';
import {resources,resourceKeys,recipeFor,craftLimit,craft,machineResources,capacity,freeCapacity,acceptsDeposit,
  depositResource,withdrawResource,withdrawAll,FIELD_MEDGEL_LIMIT,conveyorResources} from './inventory.js';
import {canUpgradeScanner} from '../shared/simulation/actions.js';
import {rocketModuleRecipe,ROCKET_MODULES} from '../shared/simulation/base-services.js';
import {buildingProfile,buildingStatus,isInspectableBuilding,recipeState,expeditionUIProgress} from './ui-model.js';

const el=id=>document.getElementById(id);
const setText=(node,value)=>{const text=String(value);if(node&&node.textContent!==text)node.textContent=text;};

function resourceIcon(key){
  const c=document.createElement('canvas');c.width=c.height=24;
  const ctx=c.getContext('2d');
  const poly=(color,points)=>{ctx.fillStyle=color;ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fill()};
  const rock=(x,y,w,h,top,face)=>{
    poly('#292330',[[x,y],[x+w*.25,y-h],[x+w*.75,y-h],[x+w,y],[x+w*.75,y+3],[x+w*.25,y+3]]);
    poly(top,[[x+1,y-1],[x+w*.25+1,y-h+1],[x+w*.75-1,y-h+1],[x+w*.6,y+1]]);
    poly(face,[[x+w*.75-1,y-h+1],[x+w-1,y],[x+w*.75,y+2],[x+w*.6,y+1]]);
  };
  if(key==='ore'){rock(2,17,13,9,'#b0a391','#62584f');rock(11,14,10,7,'#c6b6a0','#807367')}
  else if(key==='stone'){rock(2,16,14,10,'#b49a91','#6b565d');rock(12,18,10,7,'#8e7880','#574852')}
  else if(key==='metal'){
    poly('#332a31',[[2,12],[13,5],[22,10],[22,15],[11,22],[2,17]]);
    poly('#c3b9ab',[[3,11],[13,6],[21,10],[11,16]]);
    poly('#e7dbca',[[5,11],[13,7],[19,10],[11,14]]);
    poly('#8c8490',[[11,16],[21,11],[21,14],[11,20]]);
    poly('#706e77',[[3,12],[11,16],[11,20],[3,16]]);
    ctx.fillStyle='#777580';ctx.fillRect(12,9,2,1);ctx.fillRect(8,12,1,1);
  }else if(key==='alloy'){
    poly('#24313d',[[2,11],[8,5],[19,4],[22,9],[22,15],[15,21],[4,20],[2,16]]);
    poly('#748e91',[[4,11],[9,6],[19,5],[21,9],[14,15],[4,16]]);
    poly('#baf0d7',[[6,10],[10,7],[18,6],[19,8],[13,13],[6,14]]);
    poly('#446676',[[4,16],[14,15],[14,20],[5,19]]);
    poly('#bca58b',[[15,15],[21,10],[21,14],[15,19]]);
    poly('#efd0a0',[[10,7],[13,7],[9,12],[6,13]]);
  }else if(key==='resonite'){
    poly('#222832',[[2,15],[6,7],[16,5],[22,12],[20,19],[10,22],[3,19]]);
    poly('#656f7a',[[3,14],[7,8],[16,6],[21,12],[11,18],[4,17]]);
    poly('#3b424d',[[4,17],[11,18],[21,12],[20,18],[10,21]]);
    for(let i=0;i<3;i++){ctx.strokeStyle=i===0?'#b0b7bc':'#9199a0';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(6+i*2,11+i);ctx.lineTo(15+i,8+i);ctx.stroke();}
  }else if(key==='membrane'){
    poly('#433541',[[2,12],[5,4],[15,2],[22,9],[20,18],[12,22],[4,19]]);poly('#9f826d',[[4,11],[7,5],[15,4],[20,10],[13,16],[5,17]]);poly('#6a5660',[[5,17],[13,16],[20,10],[19,17],[12,20]]);poly('#d9b795',[[7,7],[12,5],[15,5],[13,9],[8,12]]);
  }else if(key==='matrix'){
    poly('#293a44',[[2,10],[8,4],[18,3],[22,10],[21,18],[13,22],[3,18]]);poly('#708b79',[[4,10],[9,5],[18,4],[21,10],[12,15],[4,16]]);poly('#b9da9e',[[7,9],[12,6],[17,7],[15,12],[9,14]]);poly('#4f6b70',[[4,16],[12,15],[21,10],[20,17],[13,20],[5,18]]);ctx.fillStyle='#e4efb2';ctx.fillRect(11,8,2,3);
  }else if(key==='medgel'){
    ctx.fillStyle='#25313b';ctx.fillRect(7,3,10,19);ctx.fillRect(9,1,6,3);
    ctx.fillStyle='#6b8586';ctx.fillRect(8,5,8,15);ctx.fillStyle='#a5d9bb';ctx.fillRect(9,8,6,10);
    ctx.fillStyle='#d5f3b2';ctx.fillRect(10,9,2,7);ctx.fillStyle='#465664';ctx.fillRect(8,18,8,3);
    ctx.fillStyle='#ddac7a';ctx.fillRect(9,3,6,2);
  }else if(key==='wire'){
    ctx.fillStyle='#322d36';ctx.fillRect(4,4,16,16);ctx.fillRect(7,2,10,20);
    for(let i=0;i<5;i++){ctx.fillStyle=i%2?'#b87756':'#e5a078';ctx.fillRect(6+i*2,5,2,14);}
    ctx.fillStyle='#edc7a0';ctx.fillRect(4,4,16,2);ctx.fillRect(7,20,10,2);
  }else if(key==='contact'){
    poly('#2f313b',[[3,12],[12,5],[21,10],[21,16],[12,22],[3,17]]);
    poly('#c0a184',[[4,11],[12,6],[20,10],[12,15]]);
    for(let i=0;i<3;i++){ctx.fillStyle='#e6d3ac';ctx.fillRect(7+i*4,11-i,3,2);}
    poly('#72646c',[[12,15],[20,11],[20,15],[12,20]]);
  }else if(key==='mechanism'){
    ctx.fillStyle='#313742';ctx.fillRect(4,5,16,15);ctx.fillRect(8,2,8,21);ctx.fillRect(2,9,20,7);
    ctx.fillStyle='#a1b5b9';ctx.fillRect(5,7,14,12);ctx.fillRect(9,4,6,18);ctx.fillRect(3,10,18,5);
    ctx.fillStyle='#46535c';ctx.fillRect(8,9,8,7);ctx.fillStyle='#ddd0b6';ctx.fillRect(9,8,4,2);
  }else if(key==='circuit'){
    poly('#26363b',[[2,9],[13,3],[22,9],[22,16],[11,22],[2,16]]);
    poly('#6b9989',[[3,9],[13,4],[21,9],[11,17],[3,13]]);
    ctx.fillStyle='#344753';ctx.fillRect(9,9,7,6);ctx.fillStyle='#d3b78c';
    for(const [x,y] of [[4,10],[7,7],[15,7],[18,10],[7,14],[16,14]])ctx.fillRect(x,y,2,2);
  }else if(key==='cell'){
    ctx.fillStyle='#32313c';ctx.fillRect(5,4,14,18);ctx.fillRect(9,2,6,2);
    ctx.fillStyle='#a9a092';ctx.fillRect(6,5,12,16);ctx.fillStyle='#d7bd77';ctx.fillRect(7,8,10,9);
    ctx.fillStyle='#eee3ae';ctx.fillRect(8,8,3,6);ctx.fillStyle='#756f6b';ctx.fillRect(7,18,10,2);
  }else if(key==='structuralFrame'){
    poly('#2d3542',[[2,11],[13,4],[22,9],[22,14],[11,22],[2,17]]);poly('#869dab',[[3,11],[13,5],[21,9],[11,16]]);poly('#344b5a',[[6,11],[13,7],[18,10],[11,14]]);poly('#5f6c7b',[[11,16],[21,9],[21,14],[11,20]]);
  }else if(key==='insulation'){
    poly('#3a3b43',[[2,10],[12,4],[22,9],[22,16],[11,22],[2,16]]);poly('#d3c7ac',[[3,10],[12,5],[21,9],[11,16]]);for(let i=0;i<3;i++){ctx.strokeStyle='#8c8a83';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(5+i*4,11+i);ctx.lineTo(13+i*3,7+i);ctx.stroke();}poly('#847b72',[[11,16],[21,9],[21,15],[11,21]]);
  }else if(key==='seal'){
    poly('#33323b',[[3,7],[11,3],[21,8],[21,17],[12,22],[3,17]]);poly('#b79081',[[4,8],[11,4],[20,8],[12,13]]);poly('#4d4149',[[7,8],[11,6],[17,9],[12,11]]);ctx.fillStyle='#c9a48c';ctx.fillRect(7,15,12,3);
  }else if(key==='scienceKit'){
    poly('#293946',[[2,10],[12,4],[22,9],[22,17],[12,22],[2,16]]);poly('#83b5bc',[[3,10],[12,5],[21,9],[12,15]]);ctx.fillStyle='#344a57';ctx.fillRect(8,10,7,5);ctx.fillStyle='#c9e6d9';ctx.fillRect(9,11,5,2);poly('#456170',[[12,15],[21,9],[21,16],[12,21]]);
  }else if(key==='fiber'){
    ctx.strokeStyle='#493646';ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(6,19);ctx.lineTo(15,4);ctx.moveTo(10,20);ctx.lineTo(20,8);ctx.stroke();
    ctx.strokeStyle='#b78475';ctx.lineWidth=2;ctx.stroke();
    for(let i=0;i<3;i++){ctx.fillStyle='#dfb08c';ctx.fillRect(6+i*3,11+i*2,9,2)}
  }else if(key==='ice'){
    rock(2,17,14,9,'#a8cdd9','#53798e');rock(11,14,10,7,'#c4e0e7','#668da2');ctx.fillStyle='#e3f0ef';ctx.fillRect(6,10,5,1);ctx.fillRect(15,9,3,1);
  }else if(key==='water'){
    ctx.fillStyle='#2c3546';ctx.fillRect(5,5,14,16);ctx.fillRect(8,2,8,4);ctx.fillStyle='#7d9eae';ctx.fillRect(6,6,12,14);ctx.fillStyle='#517a94';ctx.fillRect(8,9,8,9);ctx.fillStyle='#b9dbe5';ctx.fillRect(9,10,2,6);ctx.fillStyle='#d3b797';ctx.fillRect(8,3,8,2);ctx.fillStyle='#425669';ctx.fillRect(6,18,12,2);
  }else if(key==='crystal'){
    poly('#3f4b51',[[3,19],[7,4],[12,8],[17,2],[22,18],[13,22]]);
    poly('#a7c7c1',[[4,18],[7,5],[11,9],[10,19]]);
    poly('#e3ebe4',[[12,20],[17,3],[20,17]]);
    poly('#789a98',[[10,19],[11,9],[17,3],[12,20]]);
  }else{
    const color='#'+(MATERIALS[key]?.color??0x92979d).toString(16).padStart(6,'0');
    if(['iron','copper','tin','silicon','steel'].includes(key)){
      poly('#242b36',[[2,12],[13,5],[22,10],[22,16],[11,22],[2,17]]);
      poly(color,[[3,11],[13,6],[21,10],[11,16]]);
      poly('#636671',[[11,16],[21,11],[21,15],[11,20]]);
      ctx.fillStyle='#ded9ce';ctx.fillRect(11,8,4,1);
    }else{
      rock(2,17,13,9,color,'#53505e');rock(11,14,10,7,color,'#696270');
      ctx.fillStyle='#e7d5b8';ctx.fillRect(12,9,2,1);
    }
  }
  return c.toDataURL();
}

export function setupUI(scene,{bag=soloBag,dispatch}={}){
  scene.stock ??= createStock();
  scene.selected=slots.includes('drill')?'drill':slots[0];
  const programme=()=> (scene.snapshot?.research??scene.research)?.volume,recipe=k=>recipeFor(k,scene.volumeMode),limit=(kind,b)=>craftLimit(kind,b,scene.volumeMode),stockRecipe=(kind,n,b,stock)=>recipeState(kind,n,b,stock,scene.volumeMode);
  const available=k=>!scene.volumeMode||(k==='freight'?volumeHaulUnlocked(programme()):volumeBuildAvailable(k,programme())),present=k=>scene.volumeMode?(volumeBuildAvailable(k)||['feeder','freight','battery','cooler','assembler','medbay','repairbay','missionyard'].includes(k)):!['cooler','missionyard'].includes(k),hasRecipe=k=>Boolean(recipe(k)&&!(scene.volumeMode&&k==='freight')),recipeKinds=slots.filter(k=>hasRecipe(k)&&present(k));
  const lockReason=k=>k==='freight'?'Первая шахта: гематит, графит, выпуск и доставка железа':k==='feeder'?'Подземная автоматизация: 8 ед. сырья, в том числе 2 гематита':k==='battery'?'Автоматический выпуск и доставка 30 ед. железа':k==='cooler'?'Четыре порции технической воды на складе':k==='assembler'?'Первая шахта и доставка четырёх порций меди':['medbay','repairbay'].includes(k)?'Первая партия железа на складе':k==='missionyard'?'Конструкционные детали, научный комплект, автоматическое железо и действующий водяной контур':'Будущий этап';
  const description=k=>scene.volumeMode&&k==='freight'?'Одна физическая шахтная лебёдка. После монтажа проложи кабель до нижней площадки.':scene.volumeMode&&k==='assembler'?'Медные проводники, механические узлы из железа и стеклокерамики; позднее электроника, конструкционные детали и научные комплекты. Выбирай операцию и подавай сырьё.':scene.volumeMode&&k==='feeder'?'Подаёт выбранный ресурс со склада либо обслуживает запрос непосредственно соседней печи, мастерской или площадки. Не забирает лишние партии.':scene.volumeMode&&k==='repairbay'?'Автоматическое обслуживание повреждённых построек: 1 реголит или 3 камня на цикл восстановления до 15 HP. Принимает запас с ленты.':scene.volumeMode&&k==='battery'?'Резерв 4 кВт·ч. Заряд от свободных 60 кВт генератора; при дефиците отдаёт до 96 кВт. Пять заводских комплектов в посадочном запасе; новые требуют энергетических ячеек.':buildingProfile(k).description;
  let tab='bag',recipeKind=recipeKinds.includes('belt')?'belt':recipeKinds[0],batch=1,transferAmount=1;
  let filter='all',category='all',returnFocus=null;
  const icons=Object.fromEntries(slots.map(k=>[k,equipmentIcon(scene,unit(k,0,0))]));
  const resourceIcons=Object.fromEntries(resourceKeys.map(k=>[k,resourceIcon(k)]));
  const image=(src)=>'<img src="'+src+'" alt="">';
  const feedback=msg=>setText(el('modal-feedback'),msg||'');
  const action=(type,fields,local,label)=>{
    if(dispatch){dispatch(type,fields,label);return}
    const result=local();
    if(result&&label)feedback(label(result));
    else if(result===0)feedback('Недостаточно материалов или свободного места');
    scene.updateStatus();
  };
  const scanner=()=>expeditionUIProgress(scene).scanner;
  const rocketModules=()=>expeditionUIProgress(scene).rocketModules;
  const sampleStage=()=>expeditionUIProgress(scene).sampleStage;
  const statusOf=p=>buildingStatus(p,{coreHealth:bag.coreHealth,health:scene.health,scanner:scanner(),
    rocketModules:rocketModules(),sampleStage:sampleStage(),
    units:scene.units??[],online:scene.snapshot?.online??scene.online,powerOverride:scene.powerOverride,phase:scene.snapshot?.phase??scene.phase,surfaceTransport:scene.snapshot?.surfaceTransport??scene.surfaceTransport,volumeProgramme:(scene.snapshot?.research??scene.research)?.volume,volumeHaul:scene.snapshot?.volumeHaul});
  let resourceFilter='owned';
  const groupedKeys=new Set(MATERIAL_GROUPS.flatMap(g=>g.keys));
  const groups=[...MATERIAL_GROUPS,...(resourceKeys.some(k=>!groupedKeys.has(k))?[{id:'other',name:'Другие материалы',keys:resourceKeys.filter(k=>!groupedKeys.has(k))}]:[])];
  const resourcePanel=el('resources');
  resourcePanel.innerHTML='<header class="resource-toolbar"><span>СКЛАД РЮКЗАКА <b id="resource-count"></b></span><div class="segmented" aria-label="Ресурсы"><button data-resource-filter="owned" aria-pressed="true">В наличии</button><button data-resource-filter="all" aria-pressed="false">Каталог</button></div></header>'
    +groups.map(g=>'<div class="resource-group" data-group="'+g.id+'"><h4>'+g.name+'</h4><div class="resource-grid">'+g.keys.map(k=>'<div class="resource-card" data-resource-card="'+k+'" title="'+MATERIALS[k].name+' — '+MATERIALS[k].description+' · Источник: '+MATERIALS[k].source+'">'+image(resourceIcons[k])+'<div><span>'+MATERIALS[k].name+'</span><strong data-bag="'+k+'">0</strong></div></div>').join('')+'</div></div>').join('');
  function refreshResources(){
    let count=0;for(const node of resourcePanel.querySelectorAll('[data-resource-card]')){
      const k=node.dataset.resourceCard,n=bag[k]??0;setText(node.querySelector('[data-bag]'),n);node.hidden=resourceFilter==='owned'&&n===0;node.classList.toggle('empty',n===0);if(n>0)count++;
    }
    for(const group of resourcePanel.querySelectorAll('.resource-group'))group.hidden=!Array.from(group.querySelectorAll('[data-resource-card]')).some(e=>!e.hidden);
    setText(el('resource-count'),count+'/'+resourceKeys.length);
    for(const button of resourcePanel.querySelectorAll('[data-resource-filter]')){const active=button.dataset.resourceFilter===resourceFilter;button.classList.toggle('selected',active);button.setAttribute('aria-pressed',String(active));}
  }
  for(const button of resourcePanel.querySelectorAll('[data-resource-filter]'))button.onclick=()=>{resourceFilter=button.dataset.resourceFilter;refreshResources();};
  el('slots').replaceChildren();el('cards').replaceChildren();
  for(const id of ['slots','cards'])el(id).classList.toggle('many-buildings',slots.filter(present).length>8);
  el('slots').classList.toggle('wide-buildings',slots.filter(present).length>14);el('slots').classList.toggle('full-buildings',slots.filter(present).length>15);
  if(scene.volumeMode){el('build-kit').open=!matchMedia('(pointer:coarse)').matches;el('build-kit').querySelector('summary span').textContent='1–9/0/P/O';}
  const vital=(key,label,max)=>'<span class="vital vital-'+key+'"><span>'+label+'</span><strong data-vital="'+key+'">—</strong><i class="hud-meter"><b data-hud-meter="'+key+'"></b></i></span>';
  el('stats').innerHTML=vital('health','ЗДОРОВЬЕ',100)+vital('coreHealth','ЯДРО',150)
    +['ore','metal','crystal','fiber','stone','alloy','medgel'].map(k=>'<span class="vital vital-'+k+' hud-resource" '+(k==='medgel'?'hidden title="K — использовать биогель"':'title="'+resources[k]+'"')+'>'+image(resourceIcons[k])+'<strong data-vital="'+k+'">0</strong></span>').join('')+'<div id="hud-cargo-summary" hidden></div>';
  const displaySlots=scene.volumeMode?[...slots.filter(k=>!['battery','cooler'].includes(k)&&present(k)),'battery','cooler']:slots;
  for(const kind of displaySlots){
    const i=slots.indexOf(kind);if(!present(kind))continue;
    for(const id of ['slots','cards']){
      const button=document.createElement('button');
      button.type='button';button.className='slot';button.dataset.item=kind;button.title=items[kind][0]+' — '+(available(kind)?description(kind):lockReason(kind));button.disabled=id==='slots'&&!available(kind);button.classList.toggle('deferred',!available(kind));
      button.innerHTML=(scene.volumeMode&&kind==='feeder'?'<kbd>9</kbd>':scene.volumeMode&&kind==='freight'?'<kbd>0</kbd>':scene.volumeMode&&kind==='battery'?'<kbd>P</kbd>':scene.volumeMode&&kind==='cooler'?'<kbd>O</kbd>':scene.volumeMode&&kind==='medbay'?'':i<10?'<kbd>'+((i+1)%10)+'</kbd>':'')+image(icons[kind])+'<small>'+items[kind][0]+'</small><b></b>';
      button.onclick=()=>{
        scene.selected=kind;
        if(id==='slots'){scene.select(kind);button.blur();}
        else renderStockDetail();
        scene.updateStatus();
      };
      el(id).append(button);
    }
  }

  function renderStockDetail(){
    const kind=scene.selected,profile=buildingProfile(kind),s=hasRecipe(kind)?stockRecipe(kind,1,bag,scene.stock):null;
    el('detail').innerHTML='<div class="stock-description">'+image(icons[kind])
      +'<div><div class="eyebrow">'+profile.category+' · '+profile.size+'</div><h3>'+profile.name+'</h3><p>'+description(kind)+'</p>'
      +'<div class="stock-facts"><span id="detail-stock"></span><span id="detail-craftable" class="muted"></span></div></div></div>'
      +'<div class="detail-actions"><button class="primary" id="place">Установить</button>'
      +(s?'<button id="open-recipe">Открыть рецепт →</button>':'')+'</div>';
    el('place').onclick=()=>{scene.toggleBag(false);scene.select(kind,true)};
    if(s)el('open-recipe').onclick=()=>{recipeKind=kind;showTab('craft')};
    refreshStockDetail();
  }
  function refreshStockDetail(){
    const kind=scene.selected,count=scene.stock[kind]??0,max=limit(kind,bag);
    if(!el('place'))return;
    setText(el('detail-stock'),'В рюкзаке: '+count);
    setText(el('detail-craftable'),hasRecipe(kind)?(max?'Можно изготовить: '+max*recipe(kind).yield:'Не хватает материалов'):scene.volumeMode&&kind==='freight'?'Полевой комплект · одна действующая линия':'Уникальная постройка');
    el('place').disabled=count<=0||!available(kind);
    setText(el('place'),!available(kind)?'Пока недоступно':count?'Установить':'Нет в рюкзаке');
  }

  const categorySelect=el('recipe-category');if(categorySelect){const all=[...new Set(recipeKinds.map(k=>buildingProfile(k).category))];categorySelect.innerHTML='<option value="all">Все категории</option>'+all.map(v=>'<option value="'+v+'">'+v+'</option>').join('');categorySelect.onchange=()=>{category=categorySelect.value;refreshCraft();};}
  const recipeList=el('recipe-list');
  recipeList.replaceChildren();
  const recipeButtons=new Map();
  for(const kind of recipeKinds){
    const selectedRecipe=recipe(kind),profile=buildingProfile(kind),button=document.createElement('button');
    button.type='button';button.className='recipe-entry';button.dataset.recipe=kind;button.classList.toggle('deferred',!available(kind));
    button.innerHTML=image(icons[kind])+'<div class="recipe-main"><small class="recipe-category">'+profile.category+'</small>'
      +'<strong>'+profile.name+' <span>×'+selectedRecipe.yield+'</span></strong></div><span class="recipe-ready"></span>';
    button.onclick=()=>{recipeKind=kind;batch=1;renderRecipe();refreshCraft();feedback('')};
    recipeList.append(button);recipeButtons.set(kind,button);
  }
  function renderRecipe(){
    const kind=recipeKind,selectedRecipe=recipe(kind);
    if(!selectedRecipe){el('recipe-detail').textContent='Рецепты пока недоступны';return;}
    const profile=buildingProfile(kind);
    el('recipe-detail').innerHTML='<div class="recipe-heading">'+image(icons[kind])+'<div><div class="eyebrow">'+profile.category+' · '+profile.size+'</div><h3>'+profile.name
      +'</h3><span class="muted" id="recipe-owned"></span></div></div><p class="recipe-purpose">'+description(kind)+'</p>'
      +'<h4>Материалы <span class="muted">нужно / есть</span></h4><div id="ingredients">'
      +Object.entries(selectedRecipe.ingredients).map(([k])=>'<div class="ingredient" data-ingredient="'+k+'">'+image(resourceIcons[k])+'<div><span>'+resources[k]
        +'</span><div class="ingredient-track" aria-hidden="true"><div data-ingredient-fill></div></div></div><strong data-need></strong><small data-available></small></div>').join('')
      +'</div><div class="quantity-label">Количество партий <span class="muted">×'+selectedRecipe.yield+' за партию</span></div>'
      +'<div class="quantity-control"><button id="batch-minus" aria-label="Уменьшить количество">−</button><input id="batch" type="number" min="1" max="999" value="'+batch+'" aria-label="Количество партий">'
      +'<button id="batch-plus" aria-label="Увеличить количество">+</button><button id="batch-max">Макс.</button></div><button id="craft" class="primary craft-button"></button><p class="muted" id="craft-hint"></p>';
    const updateBatch=n=>{batch=stockRecipe(kind,n,bag,scene.stock).batches;el('batch').value=batch;refreshCraft()};
    el('batch-minus').onclick=()=>updateBatch(batch-1);
    el('batch-plus').onclick=()=>updateBatch(batch+1);
    el('batch-max').onclick=()=>updateBatch(limit(kind,bag));
    el('batch').oninput=e=>{batch=stockRecipe(kind,e.target.value,bag,scene.stock).batches;refreshCraft()};
    el('batch').onchange=e=>updateBatch(e.target.value);
    el('batch').onkeydown=e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();e.stopPropagation();updateBatch(batch+(e.key==='ArrowUp'?1:-1));}};
    el('craft').onclick=()=>action('craft',{kind,quantity:batch},()=>craft(kind,batch,bag,scene.stock,scene.volumeMode),
      made=>'Изготовлено: '+profile.name+' ×'+made);
  }
  function refreshCraft(){
    const selectedKinds=recipeKinds.filter(k=>category==='all'||buildingProfile(k).category===category);
    const possible=selectedKinds.filter(k=>available(k)&&limit(k,bag)>0),visible=filter==='available'?possible:selectedKinds;
    setText(el('recipe-count'),possible.length+' из '+selectedKinds.length+' доступны');
    for(const button of el('recipe-filters').querySelectorAll('button')){
      button.classList.toggle('selected',button.dataset.filter===filter);
      button.setAttribute('aria-pressed',String(button.dataset.filter===filter));
    }
    if(visible.length&&!visible.includes(recipeKind)){recipeKind=visible[0];batch=1;renderRecipe();}
    for(const [kind,button] of recipeButtons){
      const n=limit(kind,bag);
      button.hidden=!visible.includes(kind);
      button.classList.toggle('selected',kind===recipeKind);
      button.classList.toggle('unavailable',!n||!available(kind));button.classList.toggle('deferred',!available(kind));
      button.setAttribute('aria-pressed',String(kind===recipeKind));
      setText(button.querySelector('.recipe-ready'),!available(kind)?lockReason(kind):n?'×'+n:'Нет сырья');
    }
    el('recipe-empty').hidden=visible.length>0;el('recipe-detail').hidden=!visible.length;
    if(!el('craft'))return;
    const state=stockRecipe(recipeKind,batch,bag,scene.stock);
    setText(el('recipe-owned'),'В рюкзаке: '+state.owned);
    for(const row of el('ingredients').children){
      const {need,have,missing}=state.missing.find(x=>x.key===row.dataset.ingredient);
      setText(row.querySelector('[data-need]'),need);
      setText(row.querySelector('[data-available]'),'/ '+have);
      row.querySelector('[data-ingredient-fill]').style.width=Math.min(100,100*have/need)+'%';
      row.classList.toggle('missing',missing>0);
    }
    el('batch-minus').disabled=batch<=1;el('batch-plus').disabled=batch>=999;
    el('batch-max').disabled=!state.max;
    el('craft').disabled=!state.canCraft||!available(recipeKind);
    setText(el('craft'),available(recipeKind)?'Изготовить ×'+state.count:'Пока недоступно');
    const missing=state.missing.filter(x=>x.missing).map(x=>resources[x.key]+' −'+x.missing);
    setText(el('craft-hint'),!available(recipeKind)?lockReason(recipeKind):missing.length?'Не хватает: '+missing.join(' · '):'Доступно партий: '+state.max);
    el('craft-hint').classList.toggle('missing',missing.length>0);
  }
  for(const button of el('recipe-filters').querySelectorAll('button'))button.onclick=()=>{
    filter=button.dataset.filter;refreshCraft();
  };

  let lastJournalKey='';
  function refreshJournal(){
    const data=journalState(scene),key=JSON.stringify(data);if(lastJournalKey===key)return;lastJournalKey=key;
    el('journal-summary').innerHTML=data.volume?'<div class="journal-brief"><span>НЕДРА</span><strong>Глубина '+data.depth+(data.depth>=400?'+':'')+' м</strong><small>Возвраты с добычей '+data.returned+'</small></div><div class="journal-brief"><span>ПОЛЕВАЯ ПРОГРАММА</span><strong>'+data.stagesDone+'/'+data.stageCount+' испытаний</strong><small>Реальные операции, не таймер</small></div><div class="journal-brief '+(data.finished?'journal-mission-complete':'')+'"><span>'+(data.finished?'МИССИЯ ПОДТВЕРЖДЕНА':'ЭКСПЕДИЦИЯ')+'</span><strong>'+data.missionTitle+'</strong><small>'+data.missionDetail+'</small></div>':'<div class="journal-brief"><span>КАРТА ЭКСПЕДИЦИИ</span><strong>Глубина '+data.depth+'/'+MAX_CAVE_SECTOR+'</strong><small>Находки камер '+data.roomClaims+'</small></div><div class="journal-brief"><span>ПОВЕРХНОСТЬ</span><strong>'+data.finds+'/'+data.sites+' находок</strong><small>Большая карта • M</small></div><div class="journal-brief"><span>СНАРЯЖЕНИЕ</span><strong>Костюм '+data.gear.suit+'/'+MAX_GEAR_LEVEL+'</strong><small>Резак '+data.gear.cutter+'/'+MAX_GEAR_LEVEL+'</small></div>';
    if(data.volume){const lead=document.createElement('div');lead.className='journal-brief journal-water-lead';lead.innerHTML='<span>ЭКСПЕДИЦИЯ // ВОДА</span><strong>Мерзлотный район</strong><small>Светло-голубые обнажения на холодной поверхности. Подтверди состав добычей.</small><button type="button" class="primary" '+(data.waterLead?'':'disabled')+'> '+(data.waterLead?'Показать ориентир':'После первой шахты')+'</button>';el('journal-summary').append(lead);lead.querySelector('button').onclick=()=>{scene.toggleBag(false);scene.volumePlanet?.toggleWaterLead(true);};}
    if(data.volume){const lead=document.createElement('div');lead.className='journal-brief journal-water-lead journal-copper-lead';lead.innerHTML='<span>ЭКСПЕДИЦИЯ // МЕДЬ</span><strong>Медный район</strong><small>Полевой прогноз окисленных медных пород. Крупные пятна куприта, состав подтверждается резаком.</small><button type="button" class="primary" '+(data.copperLead?'':'disabled')+'>'+ (data.copperLead?'Показать ориентир':'После первой шахты')+'</button>';el('journal-summary').append(lead);lead.querySelector('button').onclick=()=>{scene.toggleBag(false);scene.volumePlanet?.toggleCopperLead(true);};}
    if(data.volume&&data.deepLead){const lead=document.createElement('div');lead.className='journal-brief journal-water-lead journal-industrial-lead';lead.innerHTML='<span>ЭКСПЕДИЦИЯ // НЕДРА</span><strong>Глубокая минерализация</strong><small>За первой железной шахтой следуй по естественному спуску. Оловянная минерализация на 300–360 м, серные прожилки на 390–455 м. Ищи боковые обнажения; карта на M отмечает только ближайший открытый участок прохода.</small><button type="button" class="primary">Полевой маршрут</button>';el('journal-summary').append(lead);lead.querySelector('button').onclick=()=>{scene.toggleBag(false);scene.volumePlanet?.toggleIndustrialLead(true);};}
    if(data.volume&&data.structuralLead&&!data.finished){const lead=document.createElement('div');lead.className='journal-brief journal-water-lead journal-industrial-lead';lead.innerHTML='<span>ПРОИЗВОДСТВО // НОВЫЙ ЭТАП</span><strong>Серийные конструкционные детали</strong><small>Выбери отдельный цикл стали на электропечи и новые операции на сборочной мастерской. Готовые партии отправляй по лентам на склад. Для подготовки первой научной экспедиции развивай автоматическую шахту и водяное охлаждение; одного рюкзака недостаточно.</small>';el('journal-summary').append(lead);}
    const geology=el('journal-geology');geology.hidden=!data.volume;
    if(data.volume){
      setText(el('journal-geology-title'),'Геологический журнал · '+data.catalogue.length+'/'+VOLUME_DRILL_MATERIALS.length+' пород');
      el('journal-geology-rows').innerHTML=data.catalogue.length?data.catalogue.map(r=>'<div class="journal-sample" data-geology="'+r.key+'"><i style="background:#'+r.color.toString(16).padStart(6,'0')+'"></i><div><strong>'+r.name+'</strong><small>Первое место: '+r.firstBiome+' · глубина '+r.minDepth+'–'+r.maxDepth+' м'+(r.deepBiome!==r.firstBiome?' · глубже: '+r.deepBiome:'')+'</small></div><b>'+r.manual+' вручную'+(r.drilled?' · '+r.drilled+' буром':'')+'</b></div>').join(''):'<p class="muted">Добывай естественную породу: журнал запишет её реальное происхождение. Засыпанный грунт не считается новой находкой.</p>';
    }
    el('journal-goals').innerHTML=data.goals.map((goal,i)=>'<div class="journal-goal '+(goal.done?'done':'')+'"><b>'+String(i+1).padStart(2,'0')+'</b><div><strong>'+goal.title+'</strong><small>'+goal.description+'</small></div><span>'+ (goal.done?'Выполнено':'В работе')+'</span></div>').join('');
  }
  function showTab(next,{focus=false}={}){
    tab=next;
    el('bag-page').hidden=next!=='bag';
    el('craft-page').hidden=next!=='craft';el('journal-page').hidden=next!=='journal';
    for(const button of el('menu-tabs').querySelectorAll('button')){
      const active=button.dataset.tab===tab;
      button.classList.toggle('selected',active);button.setAttribute('aria-selected',String(active));button.tabIndex=active?0:-1;
      if(focus&&active)button.focus({preventScroll:true});
    }
    if(next==='bag')renderStockDetail();
    else if(next==='craft'){batch=1;filter='all';category='all';if(categorySelect)categorySelect.value='all';renderRecipe();refreshCraft();}
    else refreshJournal();
    feedback('');
    scene.refreshUI();
  }
  for(const button of el('menu-tabs').querySelectorAll('button'))button.onclick=()=>showTab(button.dataset.tab);
  el('menu-tabs').onkeydown=event=>{
    if(event.key==='ArrowLeft'||event.key==='ArrowRight'||event.key==='Home'||event.key==='End'){
      event.preventDefault();event.stopPropagation();
      const tabs=['bag','craft','journal'],index=tabs.indexOf(tab);showTab(event.key==='Home'?'bag':event.key==='End'?'journal':tabs[(index+(event.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length],{focus:true});
    }
  };
  function modalState(machine){
    if(el('shade').hidden)returnFocus=document.activeElement;
    el('menu-tabs').hidden=machine;el('resources').hidden=machine;
    el('machine-page').hidden=!machine;
    el('inventory').classList.toggle('inspection-mode',machine);
    el('modal-title').textContent=machine?(scene.openUnit.kind==='freight'&&scene.openUnit.volumeGrid?'Шахтная лебёдка':buildingProfile(scene.openUnit.kind).name):'Инвентарь';
    el('modal-icon').hidden=!machine;
    if(machine)el('modal-icon').src=icons[scene.openUnit.kind];
    setText(el('modal-kicker'),machine?'АВАНПОСТ / ОБСЛУЖИВАНИЕ':'ПОЛЕВОЙ ТЕРМИНАЛ');
    setText(el('modal-subtitle'),machine?buildingProfile(scene.openUnit.kind).role:'Личные ресурсы и оборудование');
    setText(el('modal-footer'),machine?'T / Esc — закрыть · R — поворот корпуса · L — ремонт ближайшей вне окна · Мир продолжает работать':scene.volumeMode?'I / Esc — закрыть · 1–9 — быстрый выбор построек':'I / Esc — закрыть · 1–9, 0 — быстрый выбор построек вне меню');
    el('shade').hidden=false;el('inventory').scrollTop=0;
    el('bag').setAttribute('aria-expanded','true');
    feedback('');
  }
  function closeModal(){
    el('shade').hidden=true;el('bag').setAttribute('aria-expanded','false');
    document.activeElement?.blur();
    if(returnFocus?.isConnected&&returnFocus!==document.body&&!returnFocus.closest('#inventory'))returnFocus.focus({preventScroll:true});
    returnFocus=null;
  }
  scene.toggleBag=(open=!scene.inBag)=>{
    scene.openUnit=null;
    scene.inBag=open;
    if(open){modalState(false);scene.select(false);showTab(tab,{focus:true});}
    else closeModal();
    scene.updateStatus();
  };

  function renderMachine(){
    const p=scene.openUnit,profile=buildingProfile(p.kind);
    el('bag-page').hidden=true;el('craft-page').hidden=true;el('journal-page').hidden=true;
    transferAmount=1;
    setText(el('machine-description'),p.kind==='freight'&&p.volumeGrid?'Временная лебёдка: физический кабель и капсула между двумя площадками. Управление в полевом блоке рядом с линией.':description(p.kind));
    setText(el('machine-class'),profile.category+' · '+(p.w/CELL)+' × '+(p.h/CELL)+' кл.');
    el('machine-summary').innerHTML='<div class="machine-condition"><div class="machine-state"><div class="machine-state-line">'
      +'<span class="eyebrow">СОСТОЯНИЕ</span><span id="machine-power-state" class="status-badge"></span></div><strong id="machine-state"></strong><small id="machine-info"></small>'
      +'<div class="meter-block" id="machine-cycle"><div class="meter-label"><span id="machine-progress-label"></span><span id="machine-progress-value"></span></div><div class="progress-track"><div id="machine-progress"></div></div></div>'
      +'<div class="meter-block"><div class="meter-label"><span>Прочность</span><span id="machine-health-value"></span></div><div class="progress-track health-progress"><div id="machine-health"></div></div></div></div>'
      +(p.kind==='missionyard'?'<section class="smelting-plan"><span class="eyebrow">ЭТАПЫ ЭКСПЕДИЦИИ</span>'+VOLUME_MISSION_STAGES.map((r,i)=>'<div class="smelting-row" data-mission-stage="'+i+'"><span></span><small></small></div>').join('')+'</section>':'')
      +(p.kind==='furnace'?'<section class="smelting-plan"><span class="eyebrow">РЕЦЕПТЫ ПЕЧИ</span>'+smeltingRecipes(p).map(r=>'<div class="smelting-row" data-smelting="'+r.id+'"><span></span><small></small></div>').join('')+'</section>':'')
      +(p.kind==='relay'?'<section id="research-checklist" class="research-checklist" hidden><header><span class="eyebrow">'+(scene.volumeMode?'ПОЛЕВЫЕ ИСПЫТАНИЯ · АВАНПОСТ':'НАЗЕМНАЯ ПРОГРАММА · ИСПЫТАНИЯ')+'</span><strong id="research-tally"></strong></header><div id="research-list"></div></section>':'')+'</div>'
      +'<div class="machine-actions"><span class="eyebrow">УПРАВЛЕНИЕ</span><button id="machine-power"></button>'
      +(outputs.includes(p.kind)?'<button id="machine-output"></button>':'')
      +(p.kind==='freight'&&!p.volumeGrid?'<button id="freight-upgrade" class="primary"></button><small id="freight-upgrade-hint" class="muted"></small>':'')
      +(p.kind==='missionyard'?'<button id="mission-stage-start" class="primary">Начать этап</button><button id="mission-stage-cancel">Отменить текущий этап</button><button id="mission-qualify" class="primary">Проверка готовности</button><button id="mission-depart" class="primary">Отправить экспедицию</button><small id="mission-stage-hint" class="muted"></small>':'')
      +(p.kind==='furnace'&&p.volumeGrid?'<label class="machine-filter">Режим печи<select id="furnace-mode"><option value="auto">Обычная переработка</option><option value="steel" '+(volumeSteelUnlocked(programme())?'':'disabled')+'>Конструкционная сталь · отдельный цикл</option></select></label><small class="muted">Режим стали не выпускает железо как готовый продукт; оно остаётся сырьём. Открывается после первых плат и ячеек.</small>':'')
      +(p.kind==='assembler'?'<label class="machine-filter">Операция<select id="assembly-process">'+assemblyRecipes(p).map(r=>'<option value="'+r.id+'" '+(p.volumeGrid&&VOLUME_STRUCTURAL_OPERATIONS.includes(r.id)&&!volumeSteelUnlocked(programme())?'disabled':'')+'>'+r.name+'</option>').join('')+'</select></label><small class="muted">Выход и входы зависят от выбранной операции. Смена сбрасывает незавершённый цикл, но не материалы.</small>':'')
      +(p.kind==='feeder'?'<label class="machine-filter">Фильтр загрузки<select id="machine-filter">'+(p.volumeGrid?'<option value="auto">По запросу соседней машины</option>':'')+conveyorResources.map(k=>'<option value="'+k+'">'+resources[k]+'</option>').join('')+'</select></label>':'')
      +(p.kind==='drill'?'<label class="machine-filter">Сырьё под головкой<select id="machine-filter"><option value="auto">Авто · '+(p.volumeGrid?'ближайшая порода':'предпочтение минералу')+'</option>'+(p.volumeGrid?VOLUME_DRILL_MATERIALS:surfaceRawMaterials).map(k=>'<option value="'+k+'">'+resources[k]+'</option>').join('')+'</select></label><small class="muted">'+(p.volumeGrid?'Реальная порода в основании, глубина до 176 м. После открытия мастерской бур выбирает боковые участки под своей опорой. Общий буфер 8 единиц.':'Выбор ограничен реальными клетками под буром. Буфер общий на 8 единиц.')+'</small>':'')
      +(p.kind==='dock'?'<label class="machine-filter">Получатель<select id="dock-route"></select></label><label class="machine-filter">Материал отправки<select id="machine-filter">'+dockMaterials.map(k=>'<option value="'+k+'">'+resources[k]+'</option>').join('')+'</select></label><small id="dock-route-hint" class="muted"></small>':'')
      +(p.kind==='relay'&&!scene.volumeMode&&(dispatch||scene.upgradeScanner)?'<button id="machine-scanner" class="scanner-action">Сканер / находка · J</button>':'')
      +(p.kind==='relay'&&!scene.volumeMode&&Number.isFinite(rocketModules())&&(dispatch||scene.assembleRocketCore)?'<button id="machine-rocket" class="scanner-action">Подготовка будущей экспедиции</button><small id="rocket-hint" class="muted"></small>':'')
      +(p.kind==='medbay'&&(dispatch||scene.healAt)?'<button id="machine-heal" class="primary">Лечиться · +40 HP</button>':'')
      +(p.kind==='medbay'&&(dispatch||scene.packFieldMedgel)?'<button id="machine-pack">Упаковать биогель · K</button>':'')
      +(p.kind==='workbench'?Object.keys(GEAR_UPGRADES).map(k=>'<div class="gear-upgrade"><button class="primary" data-gear="'+k+'"></button><small class="muted" data-gear-detail="'+k+'"></small></div>').join(''):'')
      +(p.kind==='relay'&&scene.volumeMode?'<section class="volume-field-gear"><span class="eyebrow">ПОЛЕВОЕ СНАРЯЖЕНИЕ</span>'+Object.keys(VOLUME_FIELD_GEAR).map(k=>'<div class="gear-upgrade"><button class="primary" data-gear="'+k+'"></button><small class="muted" data-gear-detail="'+k+'"></small></div>').join('')+'</section>':'')
      +'<small class="muted" id="machine-action-hint"></small></div>';
    el('machine-power').onclick=()=>action('power',{unitId:p.id},()=>{p.enabled=!p.enabled;scene.refreshPower();return true},()=> 'Команда питания выполнена');
    if(el('machine-output'))el('machine-output').onclick=()=>action('rotate',{unitId:p.id},()=>{rotateOutput(p);scene.refreshPower();return true},()=> 'Выход повёрнут');
    if(el('freight-upgrade'))el('freight-upgrade').onclick=()=>{
      if(dispatch)dispatch('freight-upgrade',{unitId:p.id},moved=>'Грузовая линия: до уровня '+moved);
      else{const result=scene.upgradeFreightStation?.(p);feedback(result?.error?'Нужны питание, свободный подъёмник и материалы':'Линия расширена');refreshMachine();}
    };
    if(el('mission-stage-start'))el('mission-stage-start').onclick=()=>action('mission-yard',{unitId:p.id,action:'start'},()=>false,()=> 'Этап начат');
    if(el('mission-qualify'))el('mission-qualify').onclick=()=>action('mission-yard',{unitId:p.id,action:'qualify'},()=>false,()=> 'Проверка начата');
    if(el('mission-depart'))el('mission-depart').onclick=()=>action('mission-yard',{unitId:p.id,action:'depart'},()=>false,()=>{if(scene.inBag&&scene.openUnit?.id===p.id){scene.toggleBag(false);scene.volumePlanet?.beginMissionView?.(p.id);}return 'Экспедиция готовится к отправлению';});
    if(el('mission-stage-cancel'))el('mission-stage-cancel').onclick=()=>action('mission-yard',{unitId:p.id,action:'cancel'},()=>false,()=> 'Этап отменён');
    if(el('furnace-mode'))el('furnace-mode').onchange=event=>action('filter',{unitId:p.id,resource:event.target.value},()=>{p.filter=event.target.value;p.elapsed=0;p.process='';return true;},()=> 'Режим печи изменён');
    if(el('assembly-process'))el('assembly-process').onchange=event=>{
      const process=event.target.value;action('assembly-process',{unitId:p.id,process},()=>{const ok=setAssemblyProcess(p,process);scene.saveProgress?.();return ok},()=> 'Операция изменена');
    };
    if(el('machine-filter'))el('machine-filter').onchange=event=>{const key=event.target.value;action('filter',{unitId:p.id,resource:key},()=>{if(p.filter!==key&&p.kind==='drill'){p.elapsed=0;p.deposit=undefined;}p.filter=key;scene.saveProgress?.();return true},()=> 'Фильтр: '+(key==='auto'?(p.kind==='feeder'?'По запросу':'Авто'):resources[key]));};
    if(el('dock-route'))el('dock-route').onchange=event=>{
      const targetId=event.target.value;
      if(dispatch)dispatch('dock-route',{unitId:p.id,targetId},()=>targetId?'Маршрут выбран':'Терминал принимает груз');
      else {const r=configureDockRoute(scene.units??[],p,targetId,rocketModules()??0);feedback(r.error?({'route-too-far':'Слишком длинный маршрут','research-incomplete':'Нужна 4-я ступень программы'}[r.error]??'Маршрут недоступен'):targetId?'Маршрут выбран':'Терминал принимает груз');if(!r.error)scene.saveProgress?.();scene.updateStatus();}
    };
    if(el('machine-scanner'))el('machine-scanner').onclick=()=>{
      if(dispatch)dispatch('scanner',{});
      else {scene.upgradeScanner?.();if(scene.notice)feedback(scene.notice);scene.updateStatus();}
    };
    if(el('machine-rocket'))el('machine-rocket').onclick=()=>{
      if(dispatch)dispatch('rocket-module',{});
      else {scene.assembleRocketCore?.();if(scene.notice)feedback(scene.notice);scene.updateStatus();}
    };
    if(el('machine-heal'))el('machine-heal').onclick=()=>{
      if(dispatch)dispatch('heal',{unitId:p.id});
      else {scene.healAt?.(p);if(scene.notice)feedback(scene.notice);scene.updateStatus();}
    };
    if(el('machine-pack'))el('machine-pack').onclick=()=>{
      if(dispatch)dispatch('medgel-pack',{unitId:p.id});
      else {scene.packFieldMedgel?.(p);if(scene.notice)feedback(scene.notice);scene.updateStatus();}
    };
    for(const button of el('machine-summary').querySelectorAll('[data-gear]'))button.onclick=()=>{
      const kind=button.dataset.gear;
      if(dispatch){if(scene.volumeMode)button.disabled=true;dispatch('gear-upgrade',{unitId:p.id,kind},scene.volumeMode?()=> 'Установлено: '+VOLUME_FIELD_GEAR[kind].name:undefined);}
      else{const result=scene.upgradeFieldGear?.(p,kind);feedback(result?.error?({'no-power':'Нужно питание','analyzer-required':'Сначала установи анализатор','materials':'Не хватает материалов','gear-complete':'Максимальный уровень'}[result.error]??'Подойди к верстаку'):'Модернизация установлена');refreshMachine();}
    };
    const cargo=machineResources(p);
    el('machine-cargo').hidden=!cargo.length;
    el('transfer-table').innerHTML=cargo.length?'<div class="transfer-head"><span>Материал</span><span>Рюкзак</span><span>Перенос</span><span>Буфер</span></div>'
      +cargo.map(k=>'<div class="transfer-row" data-resource="'+k+'"><div class="transfer-name">'+image(resourceIcons[k])+'<div>'+resources[k]
      +'<small data-role></small></div></div><strong data-player></strong><div class="transfer-buttons"><button data-take title="Забрать в рюкзак" aria-label="Забрать '+resources[k]+'">← Взять</button><button data-put title="Положить в постройку" aria-label="Положить '+resources[k]+'">Вложить →</button></div><strong data-machine></strong></div>').join(''):'';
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
    el('take-all').onclick=()=>action('transfer',{unitId:p.id,direction:'withdraw',resource:'all',quantity:null},
      ()=>withdrawAll(p,bag),n=>'Забрано ресурсов: '+n);
    refreshMachine();
  }
  function refreshMachine(){
    const p=scene.openUnit;
    if(!p||!el('machine-state'))return;
    const s=statusOf(p);
    setText(el('machine-state'),s.title);setText(el('machine-info'),s.detail);
    if(p.kind==='furnace')for(const row of smeltingPlan(p).rows){
      const node=el('machine-summary').querySelector('[data-smelting="'+row.id+'"]');if(!node)continue;
      node.dataset.state=row.state;setText(node.querySelector('span'),row.description);setText(node.querySelector('small'),row.status);
    }
    const power=el('machine-power-state');
    setText(power,s.powerText);power.dataset.tone=s.powerTone;
    el('machine-cycle').hidden=s.progress===null;
    setText(el('machine-progress-label'),s.progressLabel);
    setText(el('machine-progress-value'),s.progress===null?'':Math.round(s.progress*100)+'%');
    // The label and rendered fill must represent the same authoritative
    // cycle, including charge reset and immediate rocket completion.
    const cycle=el('machine-progress');
    cycle.style.transition='none';
    cycle.style.width=(s.progress??0)*100+'%';
    setText(el('machine-health-value'),s.hp+' / '+s.hpMax);
    const meter=el('machine-health');
    meter.style.width=s.healthFraction*100+'%';meter.classList.toggle('critical',s.healthFraction<=.3);
    setText(el('machine-power'),p.enabled?'Выключить устройство':'Включить устройство');
    el('machine-power').setAttribute('aria-pressed',String(p.enabled));
    el('machine-power').classList.toggle('enabled',Boolean(p.enabled&&p.powered));
    el('machine-power').classList.toggle('awaiting-power',Boolean(p.enabled&&!p.powered));
    if(el('machine-output')){el('machine-output').disabled=p.kind==='dock'&&Boolean(p.routeTo);setText(el('machine-output'),p.kind==='dock'&&p.routeTo?'Выход через капсулу':'Выход '+outputArrow(p.dir)+' '+((p.portLane??0)+1)+'/'+outputLanes(p)+' · Z');}
    if(el('freight-upgrade')){
      const recipe=freightUpgradeRecipe(p);
      setText(el('freight-upgrade'),recipe?recipe.name:'Линия охватывает все глубины');
      el('freight-upgrade').disabled=!recipe||!s.connected||p.freightCount>0||!Object.entries(recipe?.cost??{}).every(([k,n])=>(bag[k]??0)>=n);
      setText(el('freight-upgrade-hint'),recipe?Object.entries(recipe.cost).map(([k,n])=>MATERIALS[k].short+' '+(bag[k]??0)+'/'+n).join(' · '):'Доступ до уровня '+freightReach(p));
    }
    if(el('mission-stage-start')){const yard=missionStateOf(p),status=volumeMissionStageStatus(yard,p,p.powered&&!scene.powerOverride);el('mission-stage-start').disabled=!status.ready||yard.mode==='working'||!volumeMissionYardUnlocked(programme());const readiness=volumeMissionReadiness({programme:programme(),units:scene.units??[],phase:scene.snapshot?.phase??scene.phase,coreHealth:bag.coreHealth,powerOverride:scene.powerOverride},p),reason=({'research-incomplete':'Не завершена полевая программа','no-power':'Нужно настоящее питание','repair-required':'Восстанови ядро до 100 и площадку до 80 HP','raid-active':'Дождись завершения атаки','cooling-unavailable':'Нужен работающий водяной контур'})[readiness.reason];el('mission-qualify').hidden=!status.assembled||yard.mode==='departed';el('mission-qualify').disabled=yard.mode!=='assembled'||!readiness.ok;el('mission-depart').hidden=!status.assembled||yard.mode==='departed';el('mission-depart').disabled=yard.mode!=='qualified'||!readiness.ok;el('mission-stage-cancel').disabled=!(yard.mode==='working'||yard.mode==='qualifying'||yard.mode==='departing'&&yard.elapsed<VOLUME_MISSION_COUNTDOWN_MS);setText(el('mission-stage-hint'),status.assembled?(yard.mode==='departed'?'Первая научная экспедиция отправлена.':yard.mode==='departing'?'Последовательность отправления.':!readiness.ok?reason:yard.mode==='qualified'?'Проверка пройдена. Отправление требует твоей команды.':yard.mode==='qualifying'?'Нужны 15 с устойчивой работы аванпоста. При нарушении проверка начинается заново.':'Все секции собраны. Проведи проверку готовности.'):status.missing.length?'Недостаёт партий: '+status.missing.map(m=>MATERIALS[m.key].short+' '+m.missing).join(' · '):yard.mode==='working'?'Материалы списываются в конце этапа. При отсутствии питания работа ждёт.':'Можно начать этап.');for(let i=0;i<VOLUME_MISSION_STAGES.length;i++){const node=el('machine-summary').querySelector('[data-mission-stage="'+i+'"]'),r=VOLUME_MISSION_STAGES[i];node.dataset.state=i<yard.stage?'active':i===yard.stage?'ready':'deferred';setText(node.querySelector('span'),r.name);setText(node.querySelector('small'),i<yard.stage?'Готово':i>yard.stage?'Следующий этап':Object.entries(r.input).map(([k,n])=>MATERIALS[k].short+' '+(p[k]??0)+'/'+n).join(' · '));}}
    if(el('furnace-mode')){const select=el('furnace-mode');select.querySelector('[value=steel]').disabled=!volumeSteelUnlocked(programme());if(document.activeElement!==select)select.value=volumeFurnaceMode(p);}
    if(el('assembly-process')){const select=el('assembly-process');if(p.volumeGrid)for(const option of select.options)if(VOLUME_STRUCTURAL_OPERATIONS.includes(option.value))option.disabled=!volumeSteelUnlocked(programme());if(document.activeElement!==select)select.value=p.process||'wire';}
    if(el('machine-filter')&&document.activeElement!==el('machine-filter'))el('machine-filter').value=p.filter??(p.kind==='drill'?'auto':'ore');
    if(el('dock-route')){
      const select=el('dock-route'),reach=dockRange(rocketModules()??0),destinations=(scene.units??[]).filter(d=>d.kind==='dock'&&d.hp>0&&d!==p).map(d=>({key:dockKey(d),distance:Math.hypot(d.x-p.x,d.y-p.y),x:d.x,y:d.y})).sort((a,b)=>a.distance-b.distance);
      const key=JSON.stringify([destinations,p.routeTo,reach]);if(select.dataset.key!==key){
        select.dataset.key=key;select.replaceChildren(new Option('Приём / выдача на конвейер',''));
        for(const d of destinations){const o=new Option('Терминал '+d.x+', '+d.y+' · '+Math.round(d.distance)+' ед.',d.key);o.disabled=d.distance>reach;select.add(o);}
        if(p.routeTo&&!destinations.some(d=>d.key===p.routeTo))select.add(new Option('Получатель утрачен · '+p.routeTo.split(':').slice(1).join(', '),p.routeTo));
        select.value=p.routeTo??'';
      }
      if(document.activeElement!==select)select.value=p.routeTo??'';
      setText(el('dock-route-hint'),'Партия до 8 · зарядка 3 с · длина маршрута до '+reach+' ед. · капсула движется физически.');
    }
    const onCore=p.kind==='relay'&&canUpgradeScanner(scene.position,scene.units??[]);
    const delivered=sampleStage()==='delivered',scannerComplete=scanner()>=3;
    if(el('machine-scanner')){
      const scannerReady=delivered||!scannerComplete&&(bag.crystal??0)>=4&&(bag.metal??0)>=2;
      el('machine-scanner').disabled=!onCore||!scannerReady;
      setText(el('machine-scanner'),delivered?'Установить анализатор · J':scannerComplete?'Сканер полностью настроен':'Улучшить сканер · J');
    }
    if(scene.volumeMode&&p.kind==='relay'&&el('research-checklist')){
      const stages=volumeProgrammeStages((scene.snapshot?.research??scene.research)?.volume,scene.units??[],{powerOverride:scene.powerOverride}),checklist=el('research-checklist');
      checklist.hidden=false;setText(el('research-tally'),stages.filter(s=>s.done).length+' / '+stages.length);
      const key=JSON.stringify(stages);if(checklist.dataset.key!==key){
       const list=el('research-list'),current=stages.findIndex(stage=>!stage.done),oldCurrent=Number(checklist.dataset.current??-1),openStages=new Set([...list.querySelectorAll('details[open]')].map(e=>Number(e.dataset.stage)));
       if(!list.children.length&&current>=0)openStages.add(current);
       else if(current!==oldCurrent&&openStages.has(oldCurrent)){openStages.delete(oldCurrent);if(current>=0)openStages.add(current);}
       checklist.dataset.key=key;checklist.dataset.current=current;
       list.innerHTML=stages.map((stage,i)=>'<details class="research-stage '+(stage.done?'complete':'')+'" data-stage="'+i+'"'+(openStages.has(i)?' open':'')+'><summary><h4 class="eyebrow">'+stage.name+'</h4><b>'+stage.requirements.filter(r=>r.done).length+'/'+stage.requirements.length+'</b></summary>'+stage.requirements.map(r=>'<div class="research-requirement '+(r.done?'complete':'')+'"><i>'+(r.done?'✓':'○')+'</i><span>'+r.label+'</span><b>'+(r.needed!==undefined?Math.min(r.value,r.needed)+' / '+r.needed:r.done?'Готово':'Нужно')+'</b>'+(r.needed!==undefined?'<div class="research-meter"><i style="width:'+Math.min(100,r.value/r.needed*100)+'%"></i></div>':'')+'</div>').join('')+'</details>').join('');
      }
    }
    if(el('machine-rocket')){
      const modules=rocketModules(),complete=modules>=ROCKET_MODULES,hasSample=['installed','open'].includes(sampleStage());
      const recipe=rocketModuleRecipe(modules),hasMaterials=Boolean(recipe)&&Object.entries(recipe.cost).every(([k,n])=>(bag[k]??0)>=n);
      const research=scene.snapshot?scene.snapshot.research:scene.research,requirements=research?researchRequirements(modules,research,scene.units??[]):[];
      const verified=requirements.every(r=>r.done);
      el('machine-rocket').disabled=!onCore||complete||!hasSample||!hasMaterials||!verified;
      setText(el('machine-rocket'),complete?'Наземный комплекс подтверждён':'Подтвердить '+(modules+1)+'/'+ROCKET_MODULES+' · '+(recipe?.name??'Модуль'));
      setText(el('rocket-hint'),complete?'Наземная подготовка завершена · ракета ещё не построена':!hasSample?(delivered?'Установи доставленный анализатор':'Сначала доставь и установи образец'):
        Object.entries(recipe?.cost??{}).map(([k,n])=>MATERIALS[k].short+' '+(bag[k]??0)+'/'+n).join(' · '));
      const checklist=el('research-checklist');if(checklist){
        checklist.hidden=!requirements.length||complete||!hasSample;
        setText(el('research-tally'),requirements.filter(r=>r.done).length+' / '+requirements.length);
        const key=JSON.stringify(requirements);if(checklist.dataset.key!==key){
          checklist.dataset.key=key;
          el('research-list').innerHTML=requirements.map(r=>'<div class="research-requirement '+(r.done?'complete':'')+'"><i>'+ (r.done?'✓':'○')+'</i><span>'+r.label+'</span><b>'+ (r.needed!==undefined?Math.min(r.value,r.needed)+' / '+r.needed:r.done?'Готово':'Нужно')+'</b>'+(r.needed!==undefined?'<div class="research-meter"><i style="width:'+Math.min(100,r.value/r.needed*100)+'%"></i></div>':'')+'</div>').join('');
        }
      }
    }
    if(el('machine-heal')){
      el('machine-heal').disabled=!s.canHeal;
      setText(el('machine-heal'),s.healAmount===0?'Здоровье полное':'Лечиться · +'+s.healAmount+' HP');
    }
    if(el('machine-pack')){
      el('machine-pack').disabled=!s.canPack||(bag.medgel??0)>=FIELD_MEDGEL_LIMIT;
      setText(el('machine-pack'),'Биогель · K ('+(bag.medgel??0)+' / '+FIELD_MEDGEL_LIMIT+')');
    }
    if(p.kind==='relay'&&scene.volumeMode){
      const programme=(scene.snapshot?.research??scene.research)?.volume;
      for(const button of el('machine-summary').querySelectorAll('[data-gear]')){
        const kind=button.dataset.gear,g=volumeFieldGearState(kind,scene.gear,programme,scene.units??[],bag,{powerOverride:scene.powerOverride,station:p}),detail=el('machine-summary').querySelector(`[data-gear-detail="${kind}"]`);
        button.disabled=!onCore||!g.ready;setText(button,g.recipe.name+(g.complete?' · установлено':''));
        setText(detail,g.complete?g.recipe.effect:g.recipe.effect+' · '+(!g.verified?'Испытание: '+g.stage+' · ':'')+(!g.power?'Нужно реальное питание · ':'')+Object.entries(g.recipe.cost).map(([k,n])=>resources[k]+' '+(bag[k]??0)+'/'+n).join(' · '));
      }
    }
    if(p.kind==='workbench'){
      const gear=createGear(scene.gear);
      for(const button of el('machine-summary').querySelectorAll('[data-gear]')){
        const kind=button.dataset.gear,recipe=gearRecipe(kind,gear),title=kind==='suit'?'Костюм':'Резак',detail=el('machine-summary').querySelector(`[data-gear-detail="${kind}"]`);
        button.disabled=!recipe||!s.connected||!['installed','open'].includes(sampleStage())||!Object.entries(recipe.cost).every(([k,n])=>(bag[k]??0)>=n);
        setText(button,`${title} ${gear[kind]}/${MAX_GEAR_LEVEL} · ${recipe?.name??'Максимум'}`);
        setText(detail,recipe?recipe.effect+' · '+Object.entries(recipe.cost).map(([k,n])=>resources[k]+' '+(bag[k]??0)+'/'+n).join(' · '):'Все модификации установлены');
      }
    }
    setText(el('machine-action-hint'),p.kind==='relay'?(scene.volumeMode?(onCore?'Журнал I — полевые цели и ход испытаний':'Подойди ближе для обслуживания ядра'):!onCore?'Подойди ближе для обслуживания ядра':delivered?'Образец на базе · установка бесплатна':scannerComplete?'Сканер полностью настроен':
      'Сканер: кварц '+(bag.crystal??0)+'/4 · керамика '+(bag.metal??0)+'/2'):s.powerState);
    setText(el('cargo-capacity'),s.cargoCapacity?s.cargo+' / '+s.cargoCapacity+' ед.':'');
    for(const row of el('transfer-table').querySelectorAll('.transfer-row')){
      const k=row.dataset.resource,accepts=acceptsDeposit(p,k);
      setText(row.querySelector('[data-player]'),bag[k]??0);
      setText(row.querySelector('[data-machine]'),(p[k]??0)+(s.sharedCargo?'':' / '+capacity(p,k)));
      setText(row.querySelector('[data-role]'),p.kind==='crate'?'Хранение':p.kind==='belt'?'Перенос':p.kind==='cooler'?'Теплоноситель':accepts?'Вход':p.kind==='assembler'?'Буфер / выход':'Выход');
      row.querySelector('[data-take]').disabled=!(p[k]>0)||(k==='medgel'&&(bag.medgel??0)>=FIELD_MEDGEL_LIMIT);
      row.querySelector('[data-put]').hidden=!accepts;
      row.querySelector('[data-put]').disabled=!(bag[k]>0&&freeCapacity(p,k)>0);
    }
    for(const button of el('transfer-amount').querySelectorAll('button')){
      const selected=button.dataset.count===(transferAmount===Infinity?'all':String(transferAmount));
      button.classList.toggle('selected',selected);button.setAttribute('aria-pressed',String(selected));
    }
    el('take-all').disabled=!machineResources(p).some(k=>p[k]>0&&(k!=='medgel'||(bag.medgel??0)<FIELD_MEDGEL_LIMIT));
  }
  scene.openMachine=p=>{
    if(!isInspectableBuilding(p))return;
    scene.openUnit=p;scene.inBag=true;
    scene.select(false);modalState(true);renderMachine();scene.updateStatus();
    el('close').focus({preventScroll:true});
  };
  el('bag').onclick=e=>{if(e.detail)el('bag').blur();scene.toggleBag();};
  el('close').onclick=()=>scene.toggleBag(false);
  el('shade').onclick=e=>{if(e.target===el('shade'))scene.toggleBag(false)};
  // A dialog must return focus on close and keep Tab within it, including small
  // viewports. Escape is handled before Phaser so it doesn't close twice.
  const keydown=event=>{
    if(!scene.inBag||el('shade').hidden)return;
    if(event.key==='Escape'){
      event.preventDefault();event.stopImmediatePropagation();scene.toggleBag(false);return;
    }
    if(event.key!=='Tab')return;
    const focusable=[...el('inventory').querySelectorAll('button,input,select,[tabindex="0"]')].filter(n=>
      !n.disabled&&n.tabIndex>=0&&n.getClientRects().length>0);
    if(!focusable.length)return;
    const first=focusable[0],last=focusable.at(-1),active=document.activeElement;
    if((event.shiftKey&&active===first)||(!event.shiftKey&&active===last)||!focusable.includes(active)){
      event.preventDefault();event.stopPropagation();(event.shiftKey?last:first).focus();
    }
  };
  document.addEventListener('keydown',keydown,true);
  scene.events.once('shutdown',()=>{document.removeEventListener('keydown',keydown,true);if(scene.inBag)closeModal();});
  scene.refreshUI=()=>{
    const values={...bag,health:scene.health,coreHealth:bag.coreHealth,medgel:bag.medgel??0};
    const medgelHUD=el('stats').querySelector('.vital-medgel');if(medgelHUD){medgelHUD.hidden=!(values.medgel>0);el('stats').classList.toggle('has-medgel',values.medgel>0);}
    for(const node of el('stats').querySelectorAll('[data-vital]'))setText(node,values[node.dataset.vital]??'—');
    for(const node of el('stats').querySelectorAll('[data-hud-meter]')){const max=node.dataset.hudMeter==='health'?100:150,v=values[node.dataset.hudMeter]??0;node.style.width=Math.max(0,Math.min(100,v/max*100))+'%';node.classList.toggle('critical',v/max<.3);}
    refreshResources();
    const cargo=resourceKeys.filter(k=>!['ore','metal','crystal','fiber','stone','alloy','medgel'].includes(k)&&(bag[k]??0)>0);
    const summary=el('hud-cargo-summary');summary.hidden=!cargo.length;
    setText(summary,cargo.slice(0,3).map(k=>MATERIALS[k].short+' '+bag[k]).join(' · ')+(cargo.length>3?' · +'+(cargo.length-3):''));
    for(const button of document.querySelectorAll('.slot')){
      const k=button.dataset.item,count=scene.stock[k]??0;const unlocked=available(k);button.classList.toggle('deferred',!unlocked);if(button.parentElement?.id==='slots')button.disabled=!unlocked;button.title=items[k][0]+' — '+(unlocked?description(k):lockReason(k));
      const selected=k===(scene.inBag&&!scene.openUnit?scene.selected:scene.building);
      button.classList.toggle('selected',selected);button.setAttribute('aria-pressed',String(selected));
      button.classList.toggle('empty',count===0);
      button.setAttribute('aria-label',items[k][0]+', в рюкзаке '+count);
      setText(button.querySelector('b'),count);
    }
    if(!scene.openUnit&&tab==='bag')refreshStockDetail();
    if(scene.openUnit)refreshMachine();
    else if(scene.inBag&&tab==='craft')refreshCraft();
    else if(scene.inBag&&tab==='journal')refreshJournal();
  };
}
