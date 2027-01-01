import {resourceKeys} from './inventory.js';
import {RIFT_PROFILE} from './volume-rift-facility.js';
export const VOLUME_CAMPAIGN_VERSION=1,CAMPAIGN_CARGO_LIMIT=8;
export const campaignRiftSeed=root=>(Number(root)^0x91c4bf27)>>>0;
export const validCampaignSave=(s,seed)=>s?.version===2&&s.seed===seed&&s.volumeWorld?.seed===seed&&s.players?.local?.bag&&Array.isArray(s.units);
const ordinaryDeparture=s=>Boolean(s?.research?.volume?.firstDeparture===1&&!s.research.volume.testAccess&&s.units.some(u=>u.kind==='missionyard'&&u.process==='departed'));
export const campaignUnlocked=ordinaryDeparture;
const copy=value=>JSON.parse(JSON.stringify(value));
export function createVolumeCampaign(root,origin){
 if(!validCampaignSave(origin,root)||!ordinaryDeparture(origin)||origin.volumeWorld.profile)return null;
 return {version:VOLUME_CAMPAIGN_VERSION,root,active:'origin',serial:0,unlocked:true,worlds:{origin:copy(origin),rift:null},ledger:[]};
}
export function readVolumeCampaign(raw,root){
 if(raw?.version!==1||raw.root!==root||!['origin','rift'].includes(raw.active)||!Number.isSafeInteger(raw.serial)||raw.serial<0||!validCampaignSave(raw.worlds?.origin,root)||raw.unlocked!==true)return null;
 const r=raw.worlds.rift;if(r!==null&&(!validCampaignSave(r,campaignRiftSeed(root))||r.volumeWorld.profile!==RIFT_PROFILE))return null;if(raw.active==='rift'&&!r)return null;
 if(!Array.isArray(raw.ledger)||raw.ledger.length>64)return null;return raw;
}
export function updateCampaignWorld(campaign,active,save){
 if(!campaign||campaign.active!==active||!validCampaignSave(save,active==='origin'?campaign.root:campaignRiftSeed(campaign.root))||active==='rift'&&save.volumeWorld.profile!==RIFT_PROFILE)return null;
 return {...campaign,worlds:{...campaign.worlds,[active]:copy(save)}};
}
// One atomic value stores both independent worlds and the transfer ledger.
// The origin is debited before the destination is credited, on copies only.
// Repeating a stale request cannot duplicate cargo or roll back the other world.
export function transferCampaign(campaign,{serial,from,save,destination,cargo={}}){
 if(!campaign||campaign.serial!==serial||campaign.active!==from||!['origin','rift'].includes(from))return {error:'stale-travel'};
 const to=from==='origin'?'rift':'origin',updated=updateCampaignWorld(campaign,from,save);if(!updated)return {error:'invalid-save'};
 const next=copy(updated),target=next.worlds[to]??copy(destination);
 if(!validCampaignSave(target,to==='origin'?campaign.root:campaignRiftSeed(campaign.root))||to==='rift'&&target.volumeWorld.profile!==RIFT_PROFILE)return {error:'invalid-destination'};
 const source=next.worlds[from].players.local.bag,receiver=target.players.local.bag,manifest={};let sum=0;
 for(const [key,n] of Object.entries(cargo)){
  if(!resourceKeys.includes(key)||key==='medgel'||!Number.isSafeInteger(n)||n<0)return {error:'invalid-cargo'};
  if(!n)continue;sum+=n;const have=source[key]??0,existing=receiver[key]??0;if(!Number.isSafeInteger(have)||have<n||!Number.isSafeInteger(existing)||existing<0||!Number.isSafeInteger(existing+n))return {error:'insufficient-cargo'};manifest[key]=n;
 }
 if(sum>CAMPAIGN_CARGO_LIMIT)return {error:'cargo-limit'};
 for(const [key,n] of Object.entries(manifest)){source[key]-=n;receiver[key]=(receiver[key]??0)+n;}
 next.worlds[to]=target;next.active=to;next.serial++;next.ledger=[...next.ledger,{id:next.serial,from,to,cargo:manifest}].slice(-64);
 return {error:null,campaign:next};
}
