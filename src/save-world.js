import {localCampaignSelection} from './volume-campaign-storage.js';
import {volumeTestRequested} from './volume-test-access.js';
import {createSurfaceTransport,serializeSurfaceTransport} from '../shared/simulation/surface-transport.js';
import {createGroundResearch} from '../shared/simulation/ground-research.js';
import {remoteSavedState} from './remote-surface-state.js';
import {ROCKET_MODULES} from '../shared/simulation/base-services.js';
import {createGear} from '../shared/simulation/expedition-gear.js';
import {loadCaveProgress,encodeCaveProgress,selectCaveProgress} from './expedition-progress.js';
import {restoreExploration} from '../shared/simulation/expedition.js';
import {saveSurfaceEcology,persistedSurfaceEnemy} from '../shared/simulation/surface-ecology.js';
import {GENERATOR_VERSION,isFrontier,isOuterFrontier,FIRST_FRONTIER_WIDTH,INNER_WIDTH,FRONTIER_WIDTH,EXTENDED_WIDTH,CONTINENT_WIDTH,isFarFrontier} from '../shared/simulation/geography.js';
import {gameState,propId,naturalResources,createBag,CORE_HEALTH} from './world.js';
import {unit,STARTER_STOCK_VERSION} from './factory.js';

const key=seed=>new URLSearchParams(globalThis.location?.search??'').get('world')==='volume'?'ashfall.volume.v1.'+seed:'ashfall.world.v'+GENERATOR_VERSION+'.'+seed;
const last='ashfall.lastSeed';
export function selectWorld(){
  const url=new URL(location.href);
  let seed=8237,save=null,campaignSelection=null;
  try {
    seed=Number(url.searchParams.get('seed')??localStorage.getItem(last)??8237)>>>0;
    localStorage.setItem(last,String(seed));
    const data=JSON.parse(localStorage.getItem(key(seed)));
    if(data?.generator===GENERATOR_VERSION&&data.seed===seed&&url.searchParams.get('world')!=='volume')save=data;
  }catch{ /* Storage can be disabled. Play in memory in that case. */ }
  if(url.searchParams.get('world')==='volume'&&!url.searchParams.has('coop')){try{campaignSelection=localCampaignSelection(localStorage,seed,{isolated:volumeTestRequested(url.search)});seed=campaignSelection.seed;}catch{}}
  const button=document.getElementById('world');
  button.hidden=false;
  button.textContent=campaignSelection?.active==='rift'?'Разлом · '+campaignSelection.root:'Мир '+seed;
  button.onclick=()=>{
    const choice=window.prompt('Введите номер мира от 0 до 4294967295. Новый номер создаст мир, знакомый откроет сохранение.',String(crypto.getRandomValues(new Uint32Array(1))[0]));
    button.blur();
    if(choice===null||!/^\d{1,10}$/.test(choice)||Number(choice)>4294967295)return;
    url.searchParams.delete('spawn');
    url.searchParams.set('seed',choice);
    location.assign(url);
  };
  return {seed,save,campaignSelection};
}
export function serializeWorld(s){
  const resources={};
  for(const p of s.props){
    if(p.remote)continue;
    if(naturalResources[p.kind])resources[propId(p)]=p.hp;
    if(p.kind==='deposit')resources[propId(p)]=p.reserve;
  }
  const units=s.units.map(p=>Object.fromEntries(Object.keys(unit(p.kind,p.x,p.y,p.dir,p.portLane)).map(k=>[k,p[k]])));
  const {sector,scanner,kills,visited}=s.expedition;
  return {...(s.volumePlanet?.serialize()??{}),generator:GENERATOR_VERSION,starterStockVersion:STARTER_STOCK_VERSION,surfaceFrontier:3,remoteFrontier:1,remoteState:remoteSavedState(s.remoteWorld),surfaceSurveyCols:Math.ceil(s.surfaceSurvey?.cols??(s.seed===null?INNER_WIDTH:CONTINENT_WIDTH)/(s.seed===null?64:256)),surfaceSurveyCell:s.surfaceSurvey?.cell??(s.seed===null?64:256),seed:s.seed,resources,units,bag:{...gameState},
    position:{...s.position},journey:s.journey?.save()??null,health:s.health,gear:createGear(s.gear),research:createGroundResearch(s.research),surfaceTransport:serializeSurfaceTransport(s.surfaceTransport),stock:s.stock,savedHp:s.savedHp,equipped:s.equipped,
    wave:s.wave,phase:s.phase,enemies:s.enemies.map(persistedSurfaceEnemy),surfaceEcology:saveSurfaceEcology(s.ecology),surfaceSurvey:[...(s.surfaceSurvey?.visited??s.savedSurfaceSurvey??[])],surfaceFinds:(s.surfaceFinds??[]).filter(f=>f.collected).map(f=>f.id),
    sector,scanner,kills:[...kills],visited:[...visited],depleted:[...s.depletedCaveVeins],sample:s.expedition.sample,rocketModules:s.expedition.rocketModules??0,caveLevels:encodeCaveProgress(s.expedition.levels??{1:{kills,visited,depleted:s.depletedCaveVeins}})};
}
export function restoreWorld(s,data,preview){
  Object.assign(gameState,createBag(),{coreHealth:CORE_HEALTH},data.bag);gameState.medgel=Math.max(0,Math.min(3,Number.isInteger(data.bag?.medgel)?data.bag.medgel:0));const savedCols=Number.isSafeInteger(data.surfaceSurveyCols)&&data.surfaceSurveyCols>0?data.surfaceSurveyCols:(data.surfaceFrontier>=3?EXTENDED_WIDTH:data.surfaceFrontier>=2?FRONTIER_WIDTH:data.surfaceFrontier?FIRST_FRONTIER_WIDTH:INNER_WIDTH)/64,newCell=(s.seed??data.seed)===null?64:256,newCols=Math.ceil(((s.seed??data.seed)===null?INNER_WIDTH:CONTINENT_WIDTH)/newCell),savedCell=Number.isSafeInteger(data.surfaceSurveyCell)&&data.surfaceSurveyCell>0?data.surfaceSurveyCell:64;
  s.savedSurfaceSurvey=(data.surfaceSurvey??[]).filter(n=>Number.isSafeInteger(n)&&n>=0).map(n=>Math.floor(Math.floor(n/savedCols)*savedCell/newCell)*newCols+Math.floor(n%savedCols*savedCell/newCell));
  s.props=s.props.filter(p=>{
    const value=data.resources?.[propId(p)];
    if(value===undefined&&((!data.surfaceFrontier&&isFrontier(p.x,p.y))||(Number(data.surfaceFrontier??0)<2&&isOuterFrontier(p.x,p.y))||(Number(data.surfaceFrontier??0)<3&&isFarFrontier(p.x,p.y))))return true; // old saves lack all frontier IDs
    if(p.kind==='deposit')p.reserve=value;
    if(naturalResources[p.kind]){p.hp=value;return value>0;}
    return true;
  });
  s.units=data.units.map(p=>Object.assign(unit(p.kind,p.x,p.y,p.dir,p.portLane),p));
  s.savedHp=data.savedHp;s.gear=createGear(data.gear);s.research=createGroundResearch(data.research);s.surfaceTransport=createSurfaceTransport(data.surfaceTransport);
  s.equipped=data.equipped;
  if(!preview)s.position={...data.position};
  s.depletedCaveVeins=new Set(data.depleted);
  s.expedition={sector:1,scanner:data.scanner??0,kills:new Set(),visited:new Set(),sample:restoreExploration(data.sample),rocketModules:Math.max(0,Math.min(ROCKET_MODULES,Number(data.rocketModules)||0)),levels:loadCaveProgress(data)};
  selectCaveProgress(s,1);
}
export function autosave(scene){
  function store(){
    if(scene.phase==='lost'||scene.phase==='won')return;
    try{localStorage.setItem(key(scene.seed),JSON.stringify(serializeWorld(scene)));}
    catch{scene.message('Не удалось записать сохранение');}
  }
  scene.saveProgress=store;
  scene.time.addEvent({delay:5000,loop:true,callback:store});
  scene.events.on('pause',store);
  scene.events.on('resume',store);
  window.addEventListener('pagehide',store);
  scene.events.once('shutdown',()=>window.removeEventListener('pagehide',store));
  document.getElementById('restart').onclick=()=>{
    try{localStorage.removeItem(key(scene.seed));}catch{}
    location.reload();
  };
}
