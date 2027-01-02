import {campaignRiftSeed,readVolumeCampaign,updateCampaignWorld,validCampaignWorldUpdate,createVolumeCampaign,transferCampaign,beginCampaignTransit,orbitalCampaignAction} from '../shared/simulation/volume-campaign.js';
import {volumeSaveKey} from './volume-test-access.js';
export const volumeCampaignKey=root=>'ashfall.volume.campaign.v1.'+root;
export function getVolumeCampaign(storage,root){
 try{return readVolumeCampaign(JSON.parse(storage.getItem(volumeCampaignKey(root))),root);}catch{return null;}
}
export function localCampaignSelection(storage,root,{isolated=false}={}){
 const campaign=isolated?null:getVolumeCampaign(storage,root),active=campaign?.active??'origin';
 return {root,active,seed:active==='rift'?campaignRiftSeed(root):root,serial:campaign?.serial??null,transit:Boolean(campaign?.transit)};
}
export function loadLocalCampaignSave(storage,selection,test=false){
 if(selection?.serial!==null&&!test){const c=getVolumeCampaign(storage,selection.root);if(c&&c.serial===selection.serial&&c.active===selection.active)return c.worlds[c.active];return null;}
 try{return JSON.parse(storage.getItem(volumeSaveKey(selection.seed,test)));}catch{return null;}
}
// Adapt the existing save lifecycle to one atomic campaign record. Older
// pages or late worker results are refused once departure advances its serial.
export function campaignSaveStorage(storage,selection){
 if(selection.serial===null)return storage;
 const key=volumeCampaignKey(selection.root);
 const get=()=>{const c=getVolumeCampaign(storage,selection.root);return c&&c.serial===selection.serial&&c.active===selection.active?c:null;};
 return {
  getItem(){const c=get();return c?JSON.stringify(c.worlds[c.active]):null;},
  setItem(_,text){const c=get(),save=JSON.parse(text);if(!validCampaignWorldUpdate(c,selection.active,save))throw Error('Stale campaign page');storage.setItem(key,JSON.stringify({...c,worlds:{...c.worlds,[selection.active]:save}}));},
  removeItem(){throw Error('Campaign world reset requires a fresh snapshot');}
 };
}
export function commitCampaignTravel(storage,selection,save,destination,cargo){
 const existing=getVolumeCampaign(storage,selection.root);
 if(selection.serial===null&&existing)return {error:'stale-travel'};
 const c=existing??createVolumeCampaign(selection.root,save);if(!c)return {error:'departure-required'};
 const result=transferCampaign(c,{serial:selection.serial??0,from:selection.active,save,destination,cargo});
 if(result.error)return result;
 storage.setItem(volumeCampaignKey(selection.root),JSON.stringify(result.campaign));return result;
}

export function resetCampaignWorld(storage,selection,fresh){const c=getVolumeCampaign(storage,selection.root);if(!c||c.serial!==selection.serial||c.active!==selection.active)return false;const updated=updateCampaignWorld(c,selection.active,fresh);if(!updated)return false;updated.serial++;storage.setItem(volumeCampaignKey(selection.root),JSON.stringify(updated));return true;}

export function commitCampaignTransit(storage,selection,save,destination,cargo){
 const existing=getVolumeCampaign(storage,selection.root);if(selection.serial===null&&existing)return {error:'stale-travel'};
 const c=existing??createVolumeCampaign(selection.root,save);if(!c)return {error:'departure-required'};
 const result=beginCampaignTransit(c,{serial:selection.serial??0,from:selection.active,save,destination,cargo});if(result.error)return result;
 storage.setItem(volumeCampaignKey(selection.root),JSON.stringify(result.campaign));return result;
}
export function commitOrbitalAction(storage,root,serial,action,fields={}){
 const campaign=getVolumeCampaign(storage,root),result=orbitalCampaignAction(campaign,{...fields,serial,action});if(result.error)return result;
 storage.setItem(volumeCampaignKey(root),JSON.stringify(result.campaign));return result;
}
