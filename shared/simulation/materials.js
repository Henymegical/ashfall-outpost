// Canonical material identity, not colour alone. Legacy save keys remain stable;
// their generic contents have concrete physical meaning in the new economy.
// Recipes are deliberately abstract game processes, not laboratory procedures.
export const MATERIALS=Object.freeze({
 ore:{name:'Реголит',short:'Реголит',color:0xab9b8e,source:'Поверхностные рыхлые залежи',description:'Силикатная пыль и обломки породы; сырьё для спекания.'},
 metal:{name:'Стеклокерамика',short:'Керамика',color:0xc9bdac,source:'Электропечь',description:'Спечённый силикатный материал для первых деталей.'},
 stone:{name:'Базальт',short:'Базальт',color:0x938a99,source:'Камни и стены пещеры',description:'Твёрдая строительная порода.'},
 fiber:{name:'Биоволокно',short:'Волокно',color:0xc1aa83,source:'Местная флора',description:'Волокнистый органический материал.'},
 crystal:{name:'Кварц',short:'Кварц',color:0xb6d5ca,source:'Кристаллические наросты и дальние кварцевые залежи',description:'Диоксид кремния, силикатное и оптическое сырьё.'},
 alloy:{name:'Силикатный композит',short:'Композит',color:0xc6c2df,source:'Сохранённые запасы; серийное производство пока недоступно',description:'Упрочнённая стеклокерамическая матрица.'},
 resonite:{name:'Графит',short:'Графит',color:0x727d88,source:'Графитовые прослойки и жилы пещер',description:'Углеродное сырьё для металлургических и композитных процессов.'},
 membrane:{name:'Биополимерное сырьё',short:'Биополимер',color:0xc99079,source:'Фауна и плотные растительные ткани',description:'Природный полимер инопланетной экосистемы.'},
 matrix:{name:'Углеродный композит',short:'Углекомпозит',color:0x94afa0,source:'Сохранённые запасы; серийное производство пока недоступно',description:'Высокопрочный материал на основе углерода и полимерной матрицы.'},
 medgel:{name:'Биогель',short:'Биогель',color:0x91ce9b,source:'Медстанция',description:'Расходный лечебный материал.'},
 hematite:{name:'Гематит',short:'Гематит',color:0xb66e63,source:'Железооксидные линзы и глубокие жилы; редкие дальние обнажения',description:'Оксид железа; металлическое железо требует переработки.'},
 cuprite:{name:'Куприт',short:'Куприт',color:0xb97856,source:'Медные жилы пещеры и дальние выветренные термальные районы',description:'Оксид меди; сырьё для медной металлургии.'},
 cassiterite:{name:'Касситерит',short:'Касситерит',color:0xa99d65,source:'Глубокая оловянная минерализация',description:'Оксид олова; исходное сырьё для олова.'},
 ice:{name:'Водяной лёд',short:'Лёд',color:0x9ecbd9,source:'Мерзлотная линза дальнего холодного района',description:'Замёрзшая вода H₂O в конечной линзе. Перевозится как твёрдое сырьё.'},
 water:{name:'Техническая вода',short:'Вода',color:0x648eae,source:'Плавление водяного льда в герметичном контуре',description:'Непитьевая вода в герметичной теплоизолированной таре; теплоноситель замкнутого контура охлаждения.'},
 sulfur:{name:'Сера',short:'Сера',color:0xd9c873,source:'Древние гидротермальные прослойки и глубокие термальные пласты',description:'Самородная сера, химическое сырьё.'},
 iron:{name:'Железо',short:'Железо',color:0xa9b8c2,source:'Электропечь',description:'Обработанный металл для механических деталей.'},
 copper:{name:'Медь',short:'Медь',color:0xdfa082,source:'Электропечь',description:'Металл для проводников и электротехники.'},
 tin:{name:'Олово',short:'Олово',color:0xc2c4cd,source:'Электропечь',description:'Металл для сплавов и электронных соединений.'},
 silicon:{name:'Кремний',short:'Кремний',color:0x98a6bf,source:'Электропечь',description:'Материал электротехники; получение представлено упрощённой игровой плавкой.'},
 wire:{name:'Медный проводник',short:'Проводник',color:0xe9a17c,source:'Сборочная мастерская',description:'Обработанная медь для передачи энергии и сигналов.'},
 contact:{name:'Контактный сплав',short:'Контакт',color:0xc2b39e,source:'Сборочная мастерская',description:'Медно-оловянная заготовка для соединителей и контактов.'},
 mechanism:{name:'Механический узел',short:'Механизм',color:0x9caebd,source:'Сборочная мастерская',description:'Комплект металлических деталей, изоляции и приводных соединений.'},
 circuit:{name:'Управляющая плата',short:'Плата',color:0x8db8aa,source:'Сборочная мастерская',description:'Собранный узел управления для сложной инфраструктуры.'},
 cell:{name:'Энергетическая ячейка',short:'Ячейка',color:0xd9c38b,source:'Сборочная мастерская',description:'Абстрактный игровой компонент накопления энергии, не готовый источник питания.'},
 steel:{name:'Конструкционная сталь',short:'Сталь',color:0x98a7af,source:'Электропечь · отдельный цикл',description:'Партия прочного конструкционного материала для крупной гражданской инфраструктуры.'},
 structuralFrame:{name:'Каркасные детали',short:'Каркас',color:0x8199a7,source:'Сборочная мастерская',description:'Стандартный комплект деталей. Большая секция собирается только на площадке.'},
 insulation:{name:'Теплоизоляционная панель',short:'Изоляция',color:0xc2b7a3,source:'Сборочная мастерская',description:'Условный комплект керамических панелей с волокнистой изоляцией.'},
 seal:{name:'Уплотнительный комплект',short:'Уплотнения',color:0xb38c81,source:'Сборочная мастерская',description:'Стандартные герметизирующие детали для оборудования и закрытых отсеков.'},
 scienceKit:{name:'Научный комплект',short:'Научкомплект',color:0x8cb7c2,source:'Сборочная мастерская',description:'Гражданский комплект приборов для первой наблюдательной миссии.'},

});
export const materialNames=Object.fromEntries(Object.entries(MATERIALS).map(([k,p])=>[k,p.name]));
export const materialColors=Object.fromEntries(Object.entries(MATERIALS).map(([k,p])=>[k,p.color]));
export const materialsOf=(value)=>Object.keys(MATERIALS).filter(k=>(value?.[k]??0)>0);
export const describeMaterials=(value,keys=materialsOf(value))=>keys.map(k=>MATERIALS[k].short+' '+(value?.[k]??0)).join(' · ');
export const emptyMaterials=()=>Object.fromEntries(Object.keys(MATERIALS).map(k=>[k,0]));

export const SMELTING=Object.freeze([
 {id:'ceramic',name:'Спекание реголита',input:{ore:1},output:'metal',ms:3000},
 {id:'iron',name:'Восстановление гематита',input:{hematite:2,resonite:1},output:'iron',ms:5600},
 {id:'copper',name:'Переработка куприта',input:{cuprite:2,resonite:1},output:'copper',ms:5400},
 {id:'tin',name:'Переработка касситерита',input:{cassiterite:2,resonite:1},output:'tin',ms:6200},
 {id:'silicon',name:'Переработка кварца',input:{crystal:2,resonite:1},output:'silicon',ms:6800},
]);
export const VOLUME_SMELTING=Object.freeze([...SMELTING,{id:'melt-water',name:'Плавление льда',input:{ice:1},output:'water',ms:3600,rejectKW:5},{id:'steel',name:'Конструкционная сталь',input:{iron:2,resonite:1},output:'steel',ms:8200,manual:true}]);
export const smeltingRecipes=()=>VOLUME_SMELTING;
export const VOLUME_FURNACE_MODES=Object.freeze(['auto',...VOLUME_SMELTING.map(r=>r.output)]);
export const volumeFurnaceMode=p=>VOLUME_FURNACE_MODES.includes(p?.filter)?p.filter:'auto';
export const volumeSmeltingSelected=p=>{const mode=volumeFurnaceMode(p);return smeltingRecipes(p).filter(r=>mode==='auto'?!r.manual:r.output===mode);};
export const volumeFurnaceAccepts=(p,key)=>volumeSmeltingSelected(p).some(r=>Object.hasOwn(r.input,key));
export const volumeFurnaceOutput=(p,key)=>volumeFurnaceMode(p)!=='steel'||key!=='iron';
export const VOLUME_SMELTING_INPUTS=Object.freeze([...new Set(VOLUME_SMELTING.flatMap(r=>Object.keys(r.input)))]);
export const VOLUME_SMELTING_OUTPUTS=Object.freeze([...new Set(VOLUME_SMELTING.map(r=>r.output))]);
export const VOLUME_SMELTING_MATERIALS=Object.freeze([...new Set([...VOLUME_SMELTING_INPUTS,...VOLUME_SMELTING_OUTPUTS])]);
export const smeltingInputs=[...new Set(SMELTING.flatMap(r=>Object.keys(r.input)))];
export const smeltingOutputs=[...new Set(SMELTING.map(r=>r.output))];
export const smeltingMaterials=[...new Set([...smeltingInputs,...smeltingOutputs])];
// The basic spherical furnace has a small reject chute: solid basalt and
// non-reactive sulfur pass through unchanged instead of clogging a real line.
export const VOLUME_FURNACE_BYPASS=Object.freeze(['stone','sulfur']);
export const VOLUME_DRILL_MATERIALS=Object.freeze(['ore','stone','crystal','hematite','cuprite','resonite','cassiterite','sulfur','ice']);
export const smeltingReady=(p,recipe)=>Boolean(recipe)&&Object.entries(recipe.input).every(([k,n])=>(p[k]??0)>=n)&&(p[recipe.output]??0)<8;
export function smeltingJob(p){
 const recipes=volumeSmeltingSelected(p),running=recipes.find(r=>r.id===p.process);
 return smeltingReady(p,running)?running:recipes.find(r=>smeltingReady(p,r))??null;
}
const inputWords={ore:'реголита',hematite:'гематита',cuprite:'куприта',cassiterite:'касситерита',crystal:'кварца',resonite:'графита',ice:'льда',iron:'железа'};
const outputWords={metal:'стеклокерамика',iron:'железо',copper:'медь',tin:'олово',silicon:'кремний',water:'партия тех. воды',steel:'сталь'};
export function smeltingDescription(recipe){return recipe?Object.entries(recipe.input).map(([k,n])=>n+' '+inputWords[k]).join(' + ')+' → 1 '+outputWords[recipe.output]+' · '+(recipe.ms/1000).toLocaleString('ru-RU')+' с':'Загрузите сырьё по одному из рецептов ниже';}
export function smeltingPlan(p){
 const running=smeltingJob(p);
 const rows=smeltingRecipes(p).map(recipe=>{
  const missing=Object.entries(recipe.input).filter(([k,n])=>(p[k]??0)<n).map(([k,n])=>({key:k,count:n-(p[k]??0)}));
  const full=(p[recipe.output]??0)>=8;
  const selected=volumeSmeltingSelected(p).includes(recipe),state=!selected?'deferred':missing.length?'missing':full?'full':running?.id===recipe.id?'active':'ready';
  const status=state==='deferred'?'Другая операция':state==='missing'?'Не хватает: '+missing.map(m=>m.count+' '+inputWords[m.key]).join(', '):state==='full'?'Выход заполнен':state==='active'?'Готово к обработке':'В очереди';
  return {id:recipe.id,description:smeltingDescription(recipe),state,status};
 });
 return {running,rows,blocked:rows.some(r=>r.state==='full')};
}

// Recipes are game abstractions. A station is locked to one explicit process,
// making parallel processing and conveyor routing meaningful rather than
// silently consuming the wrong product when a different reactant arrives.
export const ASSEMBLY=Object.freeze([
 {id:'wire',name:'Медные проводники',input:{copper:1},output:'wire',qty:2,ms:4200},
 {id:'contact',name:'Контактные заготовки',input:{copper:1,tin:1},output:'contact',qty:2,ms:5000},
 {id:'mechanism',name:'Механические узлы',input:{iron:2,alloy:1},output:'mechanism',qty:1,ms:7000},
 {id:'circuit',name:'Управляющая плата',input:{silicon:1,wire:1,contact:1},output:'circuit',qty:1,ms:8500},
 {id:'cell',name:'Энергетическая ячейка',input:{sulfur:1,resonite:1,contact:1},output:'cell',qty:1,ms:8000},
]);
// Spherical machinery starts with accessible electro-mechanical and ceramic parts;
// no hidden legacy composite station is required. All recipes are game abstractions.
export const VOLUME_STRUCTURAL_OPERATIONS=Object.freeze(['structuralFrame','insulation','seal','scienceKit']);
export const VOLUME_ASSEMBLY=Object.freeze([...ASSEMBLY.map(r=>r.id==='mechanism'?{...r,input:{iron:2,metal:1,wire:1}}:r.id==='cell'?{...r,input:{sulfur:1,resonite:1,contact:1,metal:1}}:r),
 {id:'structuralFrame',name:'Каркасные детали',input:{steel:2,mechanism:1},output:'structuralFrame',qty:1,ms:7200},
 {id:'insulation',name:'Теплоизоляционная панель',input:{metal:2,fiber:1},output:'insulation',qty:1,ms:5300},
 {id:'seal',name:'Уплотнительный комплект',input:{membrane:1,tin:1},output:'seal',qty:1,ms:5100},
 {id:'scienceKit',name:'Научный комплект',input:{circuit:1,cell:1,crystal:1},output:'scienceKit',qty:1,ms:9000},
]);
export const assemblyRecipes=()=>VOLUME_ASSEMBLY;
export const assemblyRecipe=(id,station)=>assemblyRecipes(station).find(r=>r.id===id)??null;
export const assemblyInputs=[...new Set(ASSEMBLY.flatMap(r=>Object.keys(r.input)))];
export const assemblyOutputs=ASSEMBLY.map(r=>r.output);
export const assemblyMaterials=[...new Set([...assemblyInputs,...assemblyOutputs])];
const volumeAssemblyOutputs=VOLUME_ASSEMBLY.map(r=>r.output);
export const assemblyOutputsFor=()=>volumeAssemblyOutputs;
const volumeAssemblyMaterials=[...new Set([...VOLUME_ASSEMBLY.flatMap(r=>Object.keys(r.input)),...volumeAssemblyOutputs])];
export const assemblyMaterialsFor=()=>volumeAssemblyMaterials;
export const assemblyAccepts=(station,key)=>Boolean(assemblyRecipe(station.process||'wire',station)?.input[key]);
export const assemblyState=(station)=>{
 const recipe=assemblyRecipe(station.process||'wire',station);
 if(!recipe)return {recipe:null,missing:[],full:false,ready:false};
 const missing=Object.entries(recipe.input).filter(([k,n])=>(station[k]??0)<n).map(([k,n])=>({key:k,count:n-(station[k]??0)})),full=(station[recipe.output]??0)+recipe.qty>8;
 return {recipe,missing,full,ready:!missing.length&&!full};
};
export function setAssemblyProcess(station,id){
 if(station?.kind!=='assembler'||!assemblyRecipe(id,station))return false;
 if(station.process!==id){station.process=id;station.elapsed=0;}return true;
}
export function assemblyDescription(recipe){
 return Object.entries(recipe.input).map(([k,n])=>n+' '+MATERIALS[k].short.toLowerCase()).join(' + ')+' → '+recipe.qty+' '+MATERIALS[recipe.output].short.toLowerCase()+' · '+(recipe.ms/1000).toLocaleString('ru-RU')+' с';
}

// Presentation categories for the geological inventory. They do not change
// keys, capacity, recipe validation, or the user's saved material balances.
export const MATERIAL_GROUPS=Object.freeze([
 {id:'raw',name:'Геологическое сырьё',keys:['ore','stone','crystal','hematite','cuprite','cassiterite','resonite','sulfur','ice']},
 {id:'bio',name:'Биологическое сырьё',keys:['fiber','membrane']},
 {id:'processed',name:'Переработанные материалы',keys:['metal','iron','copper','tin','silicon','alloy','matrix','water','steel']},
 {id:'parts',name:'Промышленные компоненты',keys:['wire','contact','mechanism','circuit','cell','structuralFrame','insulation','seal','scienceKit']},
 {id:'supplies',name:'Расходные материалы',keys:['medgel']},
]);
