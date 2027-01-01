import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,addPlayer} from './match.js';
import {serializeVolumeMatch} from './volume-match.js';
import {createVolumeCampaign,campaignRiftSeed,readVolumeCampaign,transferCampaign,updateCampaignWorld} from './volume-campaign.js';
import {RIFT_PROFILE} from './volume-rift-facility.js';
import {unit} from './factory.js';
function fixture(){const origin=createMatch(0,7,{volume:true}),a=addPlayer(origin,'local');a.bag.iron=12;let locked=serializeVolumeMatch(origin);assert.equal(createVolumeCampaign(7,locked),null);
 origin.research.volume.firstDeparture=1;origin.unitsById.set('departed-yard',{...unit('missionyard',3936,3200),volumeGrid:true,id:'departed-yard',missionStage:4,process:'departed'});
 const source=serializeVolumeMatch(origin),dest=createMatch(0,campaignRiftSeed(7),{volume:true,raw:{volumeWorld:{profile:RIFT_PROFILE}}}),b=addPlayer(dest,'local');b.bag.iron=0;return {source,dest:serializeVolumeMatch(dest)};}
test('campaign unlocks after actual game departure and atomically transfers limited finite cargo, never duplicate',()=>{
 const {source,dest}=fixture(),c=createVolumeCampaign(7,source);assert.ok(c);
 const bad=transferCampaign(c,{serial:0,from:'origin',save:source,destination:dest,cargo:{iron:9}});assert.equal(bad.error,'cargo-limit');
 const r=transferCampaign(c,{serial:0,from:'origin',save:source,destination:dest,cargo:{iron:8}});assert.equal(r.error,null);
 const n=r.campaign;assert.equal(n.active,'rift');assert.equal(n.worlds.origin.players.local.bag.iron,4);assert.equal(n.worlds.rift.players.local.bag.iron,8);assert.equal(c.worlds.origin.players.local.bag.iron,12);assert.equal(source.players.local.bag.iron,12);
 assert.equal(transferCampaign(n,{serial:0,from:'origin',save:source,destination:dest,cargo:{iron:8}}).error,'stale-travel');
 assert.deepEqual(readVolumeCampaign(JSON.parse(JSON.stringify(n)),7),n);
 const back=transferCampaign(n,{serial:1,from:'rift',save:n.worlds.rift,cargo:{iron:3}}).campaign;assert.equal(back.worlds.origin.players.local.bag.iron,7);assert.equal(back.worlds.rift.players.local.bag.iron,5);assert.equal(back.active,'origin');assert.equal(back.ledger.length,2);
});
test('inactive world state is preserved, test worlds and malformed cargo are rejected',()=>{
 const {source,dest}=fixture();const f=structuredClone(source);f.research.volume.testAccess=true;assert.equal(createVolumeCampaign(7,f),null);
 const c=createVolumeCampaign(7,source);assert.equal(transferCampaign(c,{serial:0,from:'origin',save:source,destination:dest,cargo:{iron:10.1}}).error,'invalid-cargo');
 const n=transferCampaign(c,{serial:0,from:'origin',save:source,destination:dest,cargo:{iron:1}}).campaign;let changed=structuredClone(n.worlds.rift);changed.coreHealth=99;
 assert.equal(updateCampaignWorld(n,'origin',source),null);const merged=updateCampaignWorld(n,'rift',changed);assert.deepEqual(merged.worlds.origin,n.worlds.origin);assert.equal(merged.worlds.rift.coreHealth,99);
});
