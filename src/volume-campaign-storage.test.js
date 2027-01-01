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
