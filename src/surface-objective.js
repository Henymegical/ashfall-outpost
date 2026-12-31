import {RADIUS} from '../shared/simulation/world.js';
import {SMELTING,ASSEMBLY,MATERIALS} from '../shared/simulation/materials.js';
import {surfaceOreKey,surfaceOreName} from '../shared/simulation/surface-geology.js';
import {isRemoteFrontier} from '../shared/simulation/geography.js';
import {researchRequirements} from '../shared/simulation/ground-research.js';
import {rocketModuleRecipe,ROCKET_MODULES} from '../shared/simulation/base-services.js';
const center=p=>p&&({x:p.x+(p.w??0)/2,y:p.y+(p.h??0)/2});
const near=(units,position,predicate)=>units.filter(predicate).sort((a,b)=>Math.hypot(center(a).x-position.x,center(a).y-position.y)-Math.hypot(center(b).x-position.x,center(b).y-position.y))[0];
// Advisory objectives are derived from observable cargo, not a mandatory
// quest counter. Returning explorers are guided toward useful real production
// rather than forever being told to go back to the cave.
export function surfaceObjective({bag={},units=[],position,mouth,modules=0,research=null,oreCells=[]}){
 const at=position??{x:0,y:0};
 const furnace=near(units,at,p=>p.kind==='furnace'),base=near(units,at,p=>p.kind==='relay'),assembly=near(units,at,p=>p.kind==='assembler');
 const approach=mouth?{x:mouth.x+mouth.w/2,y:mouth.y+mouth.h+RADIUS+32}:null;
 const compact=p=>p?center(p):null,remote=isRemoteFrontier(at.x,at.y),localMineral=remote?near(oreCells,at,p=>p.reserve>0&&surfaceOreKey(p)!=='ore'&&Math.hypot(center(p).x-at.x,center(p).y-at.y)<650):null,ready=SMELTING.slice(1).find(r=>Object.entries(r.input).every(([k,n])=>(bag[k]??0)>=n));
 if(remote&&localMineral&&(!furnace||Math.hypot(center(furnace).x-at.x,center(furnace).y-at.y)>1200))return {title:'Открытая жила · '+surfaceOreName(localMineral),detail:'Физический запас '+localMineral.reserve+' · F — добыть',target:center(localMineral)};
 if(ready){
  const input=Object.entries(ready.input).map(([k,n])=>n+' '+MATERIALS[k].short.toLowerCase()).join(' + ');
  return {title:furnace?'Добыча готова к плавке':'Поставь плавильню',detail:input+' → '+MATERIALS[ready.output].short,target:compact(furnace??base)};
 }
 const produced=near(units,at,p=>['furnace','crate'].includes(p.kind)&&['iron','copper','tin','silicon'].some(k=>p[k]>0));
 if(produced&&(!remote||Math.hypot(center(produced).x-at.x,center(produced).y-at.y)<1600)){
  const material=['iron','copper','tin','silicon'].filter(k=>produced[k]>0).map(k=>MATERIALS[k].short+' '+produced[k]).join(' · ');
  return {title:'Готовые металлы на базе',detail:material+' · забери или передай дальше',target:center(produced)};
 }
 const usable=ASSEMBLY.find(r=>Object.entries(r.input).every(([k,n])=>(bag[k]??0)>=n));
 if(usable)return {title:assembly?'Компоненты готовы к сборке':'Поставь сборочную мастерскую',detail:usable.name+' · '+usable.qty+' ед.',target:compact(assembly??base)};
 const recipe=rocketModuleRecipe(modules);
 const required=research&&recipe?researchRequirements(modules,research,units):[],missing=required?.find(r=>!r.done);
 if(modules<ROCKET_MODULES&&recipe&&Object.entries(recipe.cost).every(([k,n])=>(bag[k]??0)>=n)){
  if(!missing)return {title:'Готова следующая ступень',detail:recipe.name+' · '+(modules+1)+'/'+ROCKET_MODULES,target:compact(base)};
  if(!base||Math.hypot(center(base).x-at.x,center(base).y-at.y)<1600)return {title:'Технические испытания',detail:missing.label+(missing.needed!==undefined?' '+missing.value+'/'+missing.needed:''),target:compact(base)};
 }
 if((bag.hematite??0)>=2||(bag.cuprite??0)>=2||(bag.cassiterite??0)>=2)return {title:'Нужен графит для плавки',detail:'Тёмные углеродные жилы в стенах',target:approach};
 if(remote)return {title:'Разведка дальнего района',detail:'Ищи реальные жилы и безопасные места для аванпоста · карта M',target:null};
 return {title:'Пещера · месторождения',detail:'Подойди к открытому склону, спустись пешком',target:approach};
}
