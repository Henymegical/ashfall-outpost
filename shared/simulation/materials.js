// Canonical material identity, not colour alone. Legacy save keys remain stable;
// their generic contents have concrete physical meaning in the new economy.
// Recipes are deliberately abstract game processes, not laboratory procedures.
export const MATERIALS=Object.freeze({
 ore:{name:'Реголит',short:'Реголит',color:0xab9b8e,source:'Поверхностные рыхлые залежи',description:'Силикатная пыль и обломки породы; сырьё для спекания.'},
 metal:{name:'Стеклокерамика',short:'Керамика',color:0xc9bdac,source:'Электропечь',description:'Спечённый силикатный материал для первых деталей.'},
 stone:{name:'Базальт',short:'Базальт',color:0x938a99,source:'Камни и стены пещеры',description:'Твёрдая строительная порода.'},
 fiber:{name:'Биоволокно',short:'Волокно',color:0xc1aa83,source:'Местная флора',description:'Волокнистый органический материал.'},
 crystal:{name:'Кварц',short:'Кварц',color:0xb6d5ca,source:'Кристаллические наросты',description:'Диоксид кремния, силикатное и оптическое сырьё.'},
 alloy:{name:'Силикатный композит',short:'Композит',color:0xc6c2df,source:'Синтезатор',description:'Упрочнённая стеклокерамическая матрица.'},
 resonite:{name:'Графит',short:'Графит',color:0x727d88,source:'Графитовые жилы пещеры',description:'Углеродное сырьё для металлургических и композитных процессов.'},
 membrane:{name:'Биополимерное сырьё',short:'Биополимер',color:0xc99079,source:'Фауна и плотные растительные ткани',description:'Природный полимер инопланетной экосистемы.'},
 matrix:{name:'Углеродный композит',short:'Углекомпозит',color:0x94afa0,source:'Композитный реактор',description:'Высокопрочный материал на основе углерода и полимерной матрицы.'},
 medgel:{name:'Биогель',short:'Биогель',color:0x91ce9b,source:'Медстанция',description:'Расходный лечебный материал.'},
 hematite:{name:'Гематит',short:'Гематит',color:0xb66e63,source:'Железооксидные жилы в пещере',description:'Оксид железа; металлическое железо требует переработки.'},
 cuprite:{name:'Куприт',short:'Куприт',color:0xb97856,source:'Медные жилы в пещере',description:'Оксид меди; сырьё для медной металлургии.'},
 cassiterite:{name:'Касситерит',short:'Касситерит',color:0xa99d65,source:'Глубокая оловянная минерализация',description:'Оксид олова; исходное сырьё для олова.'},
 sulfur:{name:'Сера',short:'Сера',color:0xd9c873,source:'Глубокие термальные пласты',description:'Самородная сера, химическое сырьё.'},
 iron:{name:'Железо',short:'Железо',color:0xa9b8c2,source:'Электропечь',description:'Обработанный металл для механических деталей.'},
 copper:{name:'Медь',short:'Медь',color:0xdfa082,source:'Электропечь',description:'Металл для проводников и электротехники.'},
 tin:{name:'Олово',short:'Олово',color:0xc2c4cd,source:'Электропечь',description:'Металл для сплавов и электронных соединений.'},
 silicon:{name:'Кремний',short:'Кремний',color:0x98a6bf,source:'Электропечь',description:'Материал электротехники; получение представлено упрощённой игровой плавкой.'},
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
export const smeltingInputs=[...new Set(SMELTING.flatMap(r=>Object.keys(r.input)))];
export const smeltingOutputs=[...new Set(SMELTING.map(r=>r.output))];
export const smeltingMaterials=[...new Set([...smeltingInputs,...smeltingOutputs])];
export const smeltingReady=(p,recipe)=>Boolean(recipe)&&Object.entries(recipe.input).every(([k,n])=>(p[k]??0)>=n)&&(p[recipe.output]??0)<8;
export function smeltingJob(p){
 const running=SMELTING.find(r=>r.id===p.process);
 return smeltingReady(p,running)?running:SMELTING.find(r=>smeltingReady(p,r))??null;
}
const inputWords={ore:'реголита',hematite:'гематита',cuprite:'куприта',cassiterite:'касситерита',crystal:'кварца',resonite:'графита'};
const outputWords={metal:'стеклокерамика',iron:'железо',copper:'медь',tin:'олово',silicon:'кремний'};
export function smeltingDescription(recipe){return recipe?Object.entries(recipe.input).map(([k,n])=>n+' '+inputWords[k]).join(' + ')+' → 1 '+outputWords[recipe.output]+' · '+(recipe.ms/1000).toLocaleString('ru-RU')+' с':'Загрузите сырьё по одному из рецептов ниже';}
export function smeltingPlan(p){
 const running=smeltingJob(p);
 const rows=SMELTING.map(recipe=>{
  const missing=Object.entries(recipe.input).filter(([k,n])=>(p[k]??0)<n).map(([k,n])=>({key:k,count:n-(p[k]??0)}));
  const full=(p[recipe.output]??0)>=8;
  const state=missing.length?'missing':full?'full':running?.id===recipe.id?'active':'ready';
  const status=state==='missing'?'Не хватает: '+missing.map(m=>m.count+' '+inputWords[m.key]).join(', '):state==='full'?'Выход заполнен':state==='active'?'Готово к обработке':'В очереди';
  return {id:recipe.id,description:smeltingDescription(recipe),state,status};
 });
 return {running,rows,blocked:rows.some(r=>r.state==='full')};
}
