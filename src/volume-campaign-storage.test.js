import test from 'node:test';
import assert from 'node:assert/strict';
import {localCampaignSelection,loadLocalCampaignSave,commitCampaignTravel,campaignSaveStorage,getVolumeCampaign,resetCampaignWorld} from './volume-campaign-storage.js';
import {volumeSaveKey} from './volume-test-access.js';
import {campaignRiftSeed} from '../shared/simulation/volume-campaign.js';
const storage=()=>{const m=new Map();return {setItem:(k,v)=>m.set(k,v),getItem:k=>m.get(k)??null,removeItem:k=>m.delete(k)};};
const make=(seed,rift=false)=>({version:2,seed,volumeWorld:{seed,...(rift?{profile:'rift-prototype'}:{})},players:{local:{bag:{iron:rift?0:8}}},units:rift?[]:[{kind:'missionyard',process:'departed'}],research:{volume:{firstDeparture:rift?0:1}},coreHealth:150});
test('atomic campaign storage ignores stale world writers and preserves independent saves through a round trip',()=>{
 const s=storage(),origin=make(7),rift=make(campaignRiftSeed(7),true);s.setItem(volumeSaveKey(7),JSON.stringify(origin));const root=localCampaignSelection(s,7);assert.equal(root.serial,null);
 assert.equal(commitCampaignTravel(s,root,origin,rift,{iron:4}).error,null);const active=localCampaignSelection(s,7);assert.equal(active.seed,rift.seed);const current=loadLocalCampaignSave(s,active);assert.equal(current.players.local.bag.iron,4);
 const other=campaignSaveStorage(s,active);current.coreHealth=99;other.setItem('ignored',JSON.stringify(current));
 assert.equal(commitCampaignTravel(s,active,current,null,{iron:1}).error,null);const back=localCampaignSelection(s,7),c=getVolumeCampaign(s,7);
 assert.equal(c.worlds.rift.coreHealth,99);assert.equal(c.worlds.origin.players.local.bag.iron,5);assert.equal(c.worlds.rift.players.local.bag.iron,3);
 assert.throws(()=>other.setItem('ignored',JSON.stringify(current)),/Stale/);assert.equal(loadLocalCampaignSave(s,back).players.local.bag.iron,5);assert.equal(localCampaignSelection(s,7,{isolated:true}).seed,7);
 const fresh=make(7);fresh.research.volume.firstDeparture=0;fresh.units=[];assert.equal(resetCampaignWorld(s,back,fresh),true);assert.equal(getVolumeCampaign(s,7).worlds.rift.coreHealth,99);
});

import {commitCampaignTransit,commitOrbitalAction} from './volume-campaign-storage.js';
test('orbital stop resumes from storage, freezes both worlds and cannot duplicate cargo across old tabs',()=>{
 const s=storage(),origin=make(7),rift=make(campaignRiftSeed(7),true);s.setItem(volumeSaveKey(7),JSON.stringify(origin));const root=localCampaignSelection(s,7);
 Object.assign(origin.players.local.bag,{structuralFrame:1,metal:2,mechanism:1,cell:1});
 const start=commitCampaignTransit(s,root,origin,rift,{iron:8});assert.equal(start.error,null);const active=localCampaignSelection(s,7);assert.equal(active.transit,true);assert.equal(active.seed,7);assert.equal(loadLocalCampaignSave(s,active).players.local.bag.iron,0);
 const old=campaignSaveStorage(s,active);assert.throws(()=>old.setItem('ignored',JSON.stringify(origin)),/Stale/);assert.equal(resetCampaignWorld(s,active,origin),false);
 const dock=commitOrbitalAction(s,7,active.serial,'deploy');assert.equal(dock.error,null);assert.equal(commitOrbitalAction(s,7,active.serial,'deploy').error,'stale-transit');
 const deposit=commitOrbitalAction(s,7,dock.campaign.serial,'deposit',{resource:'iron',quantity:2});assert.equal(deposit.error,null);const loaded=localCampaignSelection(s,7);assert.equal(loaded.transit,true);assert.equal(getVolumeCampaign(s,7).station.storage.iron,2);
 const cleared=commitOrbitalAction(s,7,loaded.serial,'clear');assert.equal(cleared.error,null);const arrival=commitOrbitalAction(s,7,cleared.campaign.serial,'arrive');assert.equal(arrival.error,null);const final=localCampaignSelection(s,7);assert.equal(final.transit,false);assert.equal(final.active,'rift');assert.equal(loadLocalCampaignSave(s,final).players.local.bag.iron,6);assert.equal(getVolumeCampaign(s,7).station.storage.iron,2);
});
