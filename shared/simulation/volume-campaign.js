import {resourceKeys} from './inventory.js';
import {createGear,MAX_GEAR_LEVEL} from './expedition-gear.js';
import {RIFT_PROFILE} from './volume-rift-facility.js';
export const VOLUME_CAMPAIGN_VERSION=1,CAMPAIGN_CARGO_LIMIT=8,ORBITAL_STORAGE_LIMIT=64;
export const ORBITAL_MODULES=Object.freeze({
 warehouse:Object.freeze({name:'Расширение склада',cost:Object.freeze({iron:4,metal:2}),requires:null}),
 carrier:Object.freeze({name:'Грузовой модуль',cost:Object.freeze({mechanism:2,cell:1}),requires:'warehouse'}),
 medical:Object.freeze({name:'Медицинский модуль',cost:Object.freeze({iron:2,metal:2,cell:1}),requires:null})
});
export const ORBITAL_STARTER_COST=Object.freeze({structuralFrame:1,metal:2,mechanism:1,cell:1});
export const campaignNeedsStarter=c=>c?.station?.built===false||(!c?.station&&!c?.ledger?.length);
export const ORBITAL_MEDICAL_COST=Object.freeze({fiber:1,water:1}),ORBITAL_HEAL=25;
export const campaignCargoCapacity=c=>c?.station?.modules?.carrier===true?12:CAMPAIGN_CARGO_LIMIT;
export const orbitalStorageCapacity=s=>s?.modules?.warehouse===true?96:s?.built===false?0:s?.starter===true?24:ORBITAL_STORAGE_LIMIT;
export const campaignRiftSeed=root=>(Number(root)^0x91c4bf27)>>>0;
export const validCampaignSave=(s,seed)=>s?.version===2&&s.seed===seed&&s.volumeWorld?.seed===seed&&s.players?.local?.bag&&Array.isArray(s.units);
const ordinaryDeparture=s=>Boolean(s?.research?.volume?.firstDeparture===1&&!s.research.volume.testAccess&&s.units.some(u=>u.kind==='missionyard'&&u.process==='departed'));
export const campaignUnlocked=ordinaryDeparture;
const copy=value=>JSON.parse(JSON.stringify(value));
// Bases, their inventories, local coordinates and survey stay independent;
// the person travelling between them does not have a separate health bar.
function travelerFromSave(save){const p=save?.players?.local,raw=p?.actor?.health??save?.volumeActors?.local?.health;return {health:Number.isFinite(raw)?Math.max(0,Math.min(100,raw)):100,gear:createGear(p?.gear),equipped:p?.equipped!==false};}
const validTraveler=t=>t&&Number.isFinite(t.health)&&t.health>0&&t.health<=100&&typeof t.equipped==='boolean'&&['suit','cutter'].every(k=>Number.isSafeInteger(t.gear?.[k])&&t.gear[k]>=0&&t.gear[k]<=MAX_GEAR_LEVEL);
export const campaignTraveler=c=>c?.transit?.traveler??travelerFromSave(c?.worlds?.[c?.active]);
function carryTraveler(target,person){const p=target.players.local,old=createGear(p.gear);p.actor={...p.actor,health:person.health};if(target.volumeActors?.local)target.volumeActors.local.health=person.health;
 // Old separate-world saves may have paid upgrades on either planet.
 // Preserve those purchased levels when they meet; future flights carry them.
 p.gear={suit:Math.max(old.suit,person.gear.suit),cutter:Math.max(old.cutter,person.gear.cutter)};p.equipped=person.equipped;
}
export function createVolumeCampaign(root,origin){
 if(!validCampaignSave(origin,root)||!ordinaryDeparture(origin)||origin.volumeWorld.profile)return null;
 return {version:VOLUME_CAMPAIGN_VERSION,root,active:'origin',serial:0,unlocked:true,worlds:{origin:copy(origin),rift:null},ledger:[]};
}
export function readVolumeCampaign(raw,root){
 if(raw?.version!==1||raw.root!==root||!['origin','rift'].includes(raw.active)||!Number.isSafeInteger(raw.serial)||raw.serial<0||!validCampaignSave(raw.worlds?.origin,root)||raw.unlocked!==true)return null;
 const r=raw.worlds.rift;if(r!==null&&(!validCampaignSave(r,campaignRiftSeed(root))||r.volumeWorld.profile!==RIFT_PROFILE))return null;if(raw.active==='rift'&&!r)return null;
 if(!Array.isArray(raw.ledger)||raw.ledger.length>64)return null;
 if(raw.station!==undefined&&!validStation(raw.station))return null;if(raw.transit!==undefined&&raw.transit!==null&&!validTransit(raw))return null;return raw;
}
export function validCampaignWorldUpdate(campaign,active,save){
 return Boolean(campaign&&!campaign.transit&&campaign.active===active&&validCampaignSave(save,active==='origin'?campaign.root:campaignRiftSeed(campaign.root))&&(active!=='rift'||save.volumeWorld.profile===RIFT_PROFILE));
}
export function updateCampaignWorld(campaign,active,save){
 if(!validCampaignWorldUpdate(campaign,active,save))return null;
 return {...campaign,worlds:{...campaign.worlds,[active]:copy(save)}};
}
// One atomic value stores both independent worlds and the transfer ledger.
// The origin is debited before the destination is credited, on copies only.
// Repeating a stale request cannot duplicate cargo or roll back the other world.
export function transferCampaign(campaign,{serial,from,save,destination,cargo={}}){
 if(!campaign||campaign.serial!==serial||campaign.active!==from||!['origin','rift'].includes(from))return {error:'stale-travel'};if(campaign.transit)return {error:'transit-active'};
 const to=from==='origin'?'rift':'origin',updated=updateCampaignWorld(campaign,from,save);if(!updated)return {error:'invalid-save'};
 const next=copy(updated),target=next.worlds[to]??copy(destination);
 if(!validCampaignSave(target,to==='origin'?campaign.root:campaignRiftSeed(campaign.root))||to==='rift'&&target.volumeWorld.profile!==RIFT_PROFILE)return {error:'invalid-destination'};
 const person=travelerFromSave(next.worlds[from]);if(!validTraveler(person))return {error:'traveler-incapacitated'};
 const source=next.worlds[from].players.local.bag,receiver=target.players.local.bag,manifest={};let sum=0;
 for(const [key,n] of Object.entries(cargo)){
  if(!resourceKeys.includes(key)||key==='medgel'||!Number.isSafeInteger(n)||n<0)return {error:'invalid-cargo'};
  if(!n)continue;sum+=n;const have=source[key]??0,existing=receiver[key]??0;if(!Number.isSafeInteger(have)||have<n||!Number.isSafeInteger(existing)||existing<0||!Number.isSafeInteger(existing+n))return {error:'insufficient-cargo'};manifest[key]=n;
 }
 if(sum>campaignCargoCapacity(campaign))return {error:'cargo-limit'};
 for(const [key,n] of Object.entries(manifest)){source[key]-=n;receiver[key]=(receiver[key]??0)+n;}
 carryTraveler(target,person);next.worlds[to]=target;next.active=to;next.serial++;next.ledger=[...next.ledger,{id:next.serial,from,to,cargo:manifest}].slice(-64);
 return {error:null,campaign:next};
}

// Persistent orbital staging: the cargo is removed into a finite manifest
// before any world switch. Source simulation and saves are frozen in transit.
// This is an abstract game logistics layer; no physical flight engineering.
const otherWorld=from=>from==='origin'?'rift':'origin';
const cargoKeys=resourceKeys.filter(k=>k!=='medgel');
const validManifest=(bag,limit)=>bag!==null&&typeof bag==='object'&&!Array.isArray(bag)&&Object.entries(bag).every(([k,n])=>cargoKeys.includes(k)&&Number.isSafeInteger(n)&&n>0)&&Object.values(bag).reduce((a,b)=>a+b,0)<=limit;
const total=bag=>Object.values(bag).reduce((a,b)=>a+b,0);
const validModules=m=>m===undefined||m!==null&&typeof m==='object'&&!Array.isArray(m)&&Object.entries(m).every(([k,v])=>Object.hasOwn(ORBITAL_MODULES,k)&&typeof v==='boolean')&&(!m.carrier||m.warehouse===true);
const validArchive=a=>a===undefined||a!==null&&typeof a==='object'&&!Array.isArray(a)&&Object.keys(a).every(k=>['survey','lower'].includes(k))&&typeof a.survey==='boolean'&&typeof a.lower==='boolean'&&(!a.lower||a.survey);
const validStation=s=>s&&(s.built===undefined||typeof s.built==='boolean')&&(s.starter===undefined||s.starter===true&&s.built===true)&&(s.built!==false||!Object.values(s.modules??{}).some(Boolean)&&!s.archive&&!s.visits)&&validModules(s.modules)&&validArchive(s.archive)&&validManifest(s.storage,orbitalStorageCapacity(s))&&Number.isSafeInteger(s.visits)&&s.visits>=0;
// Survey data can be brought from the actual completed local Rift mission,
// including by explorers who already flew home before this station feature.
// A report is an independent persistent archive, not a duplicated reward.
export function campaignRiftArchiveStatus(c){
 const archive=c?.station?.archive??{survey:false,lower:false},r=c?.worlds?.rift?.riftHydrology,carried=c?.transit?.from==='rift'||c?.ledger?.some(e=>e.from==='rift'&&e.to==='origin');
 const availableSurvey=Boolean(carried&&['pumpUsed','archiveCleared','archive','gallery','complete'].every(k=>r?.progress?.[k]===true));
 const availableLower=Boolean(availableSurvey&&['started','cleared','sample','complete'].every(k=>r?.extension?.[k]===true));
 return {survey:archive.survey,lower:archive.lower,availableSurvey,availableLower,pending:availableSurvey&&!archive.survey||availableLower&&!archive.lower};
}
const validTransit=c=>{const t=c.transit;return t&&t.from===c.active&&t.to===otherWorld(t.from)&&Number.isSafeInteger(t.id)&&t.id>0&&t.id<=c.serial&&['arriving','docked','cleared'].includes(t.phase)&&validManifest(t.cargo,campaignCargoCapacity(c))&&(t.traveler===undefined||validTraveler(t.traveler))&&validStation(c.station)&&(c.station.built===false?t.starterModule===true&&t.from==='origin'&&t.phase==='arriving':t.starterModule===undefined)&&validCampaignSave(c.worlds[t.to],t.to==='origin'?c.root:campaignRiftSeed(c.root));};
const stationFor=c=>c.station??{storage:{},visits:0,...(campaignNeedsStarter(c)?{built:false}:{})};
const add=(bag,k,n)=>{const amount=(bag[k]??0)+n;if(!Number.isSafeInteger(amount)||amount<0)return false;if(amount)bag[k]=amount;else delete bag[k];return true;};
const error=reason=>({error:reason});
export function beginCampaignTransit(campaign,{serial,from,save,destination,cargo={}}){
 if(!campaign||campaign.serial!==serial||campaign.active!==from||!['origin','rift'].includes(from))return error('stale-travel');if(campaign.transit)return error('transit-active');
 // Reuse the exact existing transfer validator but escrow instead of credit.
 const checked=transferCampaign(campaign,{serial,from,save,destination,cargo});if(checked.error)return checked;
 const to=otherWorld(from),next=checked.campaign,manifest=copy(next.ledger.at(-1).cargo);
 next.active=from;next.ledger=copy(campaign.ledger);next.worlds[to]=copy(campaign.worlds[to]??destination);next.station=copy(stationFor(campaign));next.transit={id:next.serial,from,to,phase:'arriving',cargo:manifest,traveler:travelerFromSave(next.worlds[from])};
 if(next.station.built===false){
  if(from!=='origin')return error('starter-required');
  const bag=next.worlds[from].players.local.bag;
  if(Object.entries(ORBITAL_STARTER_COST).some(([k,n])=>!Number.isSafeInteger(bag[k])||bag[k]<n))return error('starter-components');
  for(const [k,n] of Object.entries(ORBITAL_STARTER_COST))bag[k]-=n;
  next.transit.starterModule=true;
 }return {error:null,campaign:next};
}
export function orbitalCampaignAction(campaign,{serial,action,resource,quantity,module}){
 if(!campaign||campaign.serial!==serial||!campaign.transit)return error('stale-transit');if(!validTransit(campaign))return error('invalid-transit');
 const c=copy(campaign),t=c.transit,s=c.station;t.traveler??=travelerFromSave(c.worlds[t.from]);if(!validTraveler(t.traveler))return error('traveler-incapacitated');
 if(s.built===false&&!['deploy','return'].includes(action))return error('starter-required');
 if(action==='deploy'){
  if(s.built!==false||t.phase!=='arriving'||t.starterModule!==true)return error('wrong-phase');
  s.built=true;s.starter=true;delete t.starterModule;t.phase='docked';s.visits++;
 }else if(action==='dock'){
  if(t.phase!=='arriving')return error('wrong-phase');t.phase='docked';s.visits++;
 }else if(action==='deposit'||action==='withdraw'){
  if(t.phase!=='docked')return error('wrong-phase');if(!cargoKeys.includes(resource)||!Number.isSafeInteger(quantity)||quantity<1)return error('invalid-cargo');
  const from=action==='deposit'?t.cargo:s.storage,to=action==='deposit'?s.storage:t.cargo,limit=action==='deposit'?orbitalStorageCapacity(s):campaignCargoCapacity(c);
  if((from[resource]??0)<quantity)return error('insufficient-cargo');if(total(to)+quantity>limit)return error('cargo-limit');
  if(!add(from,resource,-quantity)||!add(to,resource,quantity))return error('invalid-cargo');
 }else if(action==='upgrade'){
  if(t.phase!=='docked')return error('wrong-phase');
  if(!Object.hasOwn(ORBITAL_MODULES,module))return error('invalid-module');
  const spec=ORBITAL_MODULES[module];if(s.modules?.[module])return error('already-installed');if(spec.requires&&!s.modules?.[spec.requires])return error('missing-module');
  if(Object.entries(spec.cost).some(([k,n])=>(s.storage[k]??0)<n))return error('insufficient-cargo');
  for(const [k,n] of Object.entries(spec.cost))if(!add(s.storage,k,-n))return error('invalid-cargo');
  s.modules={...s.modules,[module]:true};
 }else if(action==='medical'){
  if(t.phase!=='docked')return error('wrong-phase');if(!s.modules?.medical)return error('missing-module');if(t.traveler.health>=100)return error('already-healthy');
  if(Object.entries(ORBITAL_MEDICAL_COST).some(([k,n])=>(s.storage[k]??0)<n))return error('insufficient-cargo');
  for(const [k,n] of Object.entries(ORBITAL_MEDICAL_COST))if(!add(s.storage,k,-n))return error('invalid-cargo');
  t.traveler.health=Math.min(100,t.traveler.health+ORBITAL_HEAL);
 }else if(action==='archive'){
  if(t.phase!=='docked')return error('wrong-phase');const report=campaignRiftArchiveStatus(c);if(!report.availableSurvey)return error('no-survey');if(!report.pending)return error('already-archived');
  s.archive={survey:report.survey||report.availableSurvey,lower:report.lower||report.availableLower};
 }else if(action==='clear'){
  if(t.phase!=='docked')return error('wrong-phase');t.phase='cleared';
 }else if(action==='reopen'){
  if(t.phase!=='cleared')return error('wrong-phase');t.phase='docked';
 }else if(action==='arrive'||action==='return'){
  if(action==='arrive'&&t.phase!=='cleared')return error('wrong-phase');
  const target=action==='arrive'?t.to:t.from,bag=c.worlds[target].players.local.bag;
  for(const [k,n] of Object.entries(t.cargo)){const prior=bag[k]??0;if(!Number.isSafeInteger(prior)||prior<0||!Number.isSafeInteger(prior+n))return error('invalid-cargo');bag[k]=prior+n;}
  if(action==='return'&&t.starterModule===true){
   for(const [k,n] of Object.entries(ORBITAL_STARTER_COST)){const prior=bag[k]??0;if(!Number.isSafeInteger(prior)||prior<0||!Number.isSafeInteger(prior+n))return error('invalid-cargo');bag[k]=prior+n;}
  }
  carryTraveler(c.worlds[target],t.traveler);c.active=target;c.transit=null;c.ledger=[...c.ledger,{id:c.serial+1,from:t.from,to:target,cargo:t.cargo,station:true}].slice(-64);
 }else return error('unavailable');
 c.serial++;return {error:null,campaign:c};
}
