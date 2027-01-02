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

import {beginCampaignTransit,orbitalCampaignAction,ORBITAL_STORAGE_LIMIT} from './volume-campaign.js';
test('orbital staging escrows cargo, persists the intermediate stop and forbids stale world writes',()=>{
 const {source,dest}=fixture(),c=createVolumeCampaign(7,source),start=beginCampaignTransit(c,{serial:0,from:'origin',save:source,destination:dest,cargo:{iron:8}});assert.equal(start.error,null);
 let state=readVolumeCampaign(JSON.parse(JSON.stringify(start.campaign)),7);assert.equal(state.active,'origin');assert.equal(state.worlds.origin.players.local.bag.iron,4);assert.equal(state.worlds.rift.players.local.bag.iron,0);assert.deepEqual(state.transit.cargo,{iron:8});assert.equal(state.ledger.length,0);
 const action=(a,extra={})=>{const result=orbitalCampaignAction(state,{serial:state.serial,action:a,...extra});assert.equal(result.error,null);state=readVolumeCampaign(JSON.parse(JSON.stringify(result.campaign)),7);assert.ok(state);};
 assert.equal(updateCampaignWorld(state,'origin',source),null);assert.equal(transferCampaign(state,{serial:state.serial,from:'origin',save:source,destination:dest,cargo:{iron:4}}).error,'transit-active');assert.equal(orbitalCampaignAction(state,{serial:0,action:'dock'}).error,'stale-transit');assert.equal(orbitalCampaignAction(state,{serial:state.serial,action:'arrive'}).error,'wrong-phase');
 action('dock');assert.equal(state.station.visits,1);action('deposit',{resource:'iron',quantity:5});assert.deepEqual(state.station.storage,{iron:5});assert.deepEqual(state.transit.cargo,{iron:3});action('withdraw',{resource:'iron',quantity:2});action('clear');assert.equal(orbitalCampaignAction(state,{serial:state.serial,action:'withdraw',resource:'iron',quantity:1}).error,'wrong-phase');action('arrive');assert.equal(state.active,'rift');assert.equal(state.transit,null);assert.equal(state.worlds.rift.players.local.bag.iron,5);assert.equal(state.worlds.origin.players.local.bag.iron,4);assert.equal(state.station.storage.iron,3);assert.equal(state.station.storage.iron+state.worlds.origin.players.local.bag.iron+state.worlds.rift.players.local.bag.iron,12);
 const back=beginCampaignTransit(state,{serial:state.serial,from:'rift',save:state.worlds.rift,cargo:{iron:4}});assert.equal(back.error,null);state=back.campaign;action('dock');action('withdraw',{resource:'iron',quantity:3});action('clear');action('arrive');assert.equal(state.active,'origin');assert.equal(state.worlds.origin.players.local.bag.iron,11);assert.equal(state.worlds.rift.players.local.bag.iron,1);assert.deepEqual(state.station.storage,{});
});
test('orbital cancellation returns only remaining cargo and station limits are enforced',()=>{
 const {source,dest}=fixture(),c=createVolumeCampaign(7,source);let x=beginCampaignTransit(c,{serial:0,from:'origin',save:source,destination:dest,cargo:{iron:8}}).campaign;
 const act=(action,fields={})=>{const r=orbitalCampaignAction(x,{serial:x.serial,action,...fields});if(!r.error)x=r.campaign;return r.error;};
 assert.equal(act('dock'),null);assert.equal(act('deposit',{resource:'iron',quantity:2}),null);assert.equal(act('withdraw',{resource:'iron',quantity:3}),'insufficient-cargo');assert.equal(act('deposit',{resource:'medgel',quantity:1}),'invalid-cargo');
 assert.equal(act('return'),null);assert.equal(x.active,'origin');assert.equal(x.worlds.origin.players.local.bag.iron,10);assert.equal(x.station.storage.iron,2);assert.equal(x.worlds.rift.players.local.bag.iron,0);
 const malformed=structuredClone(x);malformed.station.storage.iron=ORBITAL_STORAGE_LIMIT+1;assert.equal(readVolumeCampaign(malformed,7),null);
});

import {campaignCargoCapacity,orbitalStorageCapacity} from './volume-campaign.js';
test('station engineering is optional, paid from station stock, persistent and capacity bounded',()=>{
 const {source,dest}=fixture();source.players.local.bag={...source.players.local.bag,iron:20,metal:2,mechanism:2,cell:1,stone:20};
 let c=createVolumeCampaign(7,source);
 const start=cargo=>{const r=beginCampaignTransit(c,{serial:c.serial,from:c.active,save:c.worlds[c.active],destination:dest,cargo});if(!r.error)c=r.campaign;return r.error;};
 const act=(action,fields={})=>{const r=orbitalCampaignAction(c,{serial:c.serial,action,...fields});if(!r.error)c=readVolumeCampaign(JSON.parse(JSON.stringify(r.campaign)),7);assert.ok(c);return r.error;};
 assert.equal(campaignCargoCapacity(c),8);assert.equal(start({stone:9}),'cargo-limit');
 assert.equal(start({iron:4,metal:2}),null);assert.equal(act('upgrade',{module:'warehouse'}),'wrong-phase');assert.equal(act('dock'),null);
 assert.equal(act('upgrade',{module:'carrier'}),'missing-module');assert.equal(act('upgrade',{module:'warehouse'}),'insufficient-cargo');assert.equal(act('upgrade',{module:'__proto__'}),'invalid-module');
 assert.equal(act('deposit',{resource:'iron',quantity:4}),null);assert.equal(act('deposit',{resource:'metal',quantity:2}),null);
 assert.equal(act('upgrade',{module:'warehouse'}),null);assert.deepEqual(c.station.storage,{});assert.equal(orbitalStorageCapacity(c.station),96);assert.equal(act('upgrade',{module:'warehouse'}),'already-installed');
 assert.equal(act('return'),null);assert.equal(c.worlds.origin.players.local.bag.iron,16);assert.equal(c.worlds.origin.players.local.bag.metal,0);
 assert.equal(start({mechanism:2,cell:1}),null);assert.equal(act('dock'),null);assert.equal(act('deposit',{resource:'mechanism',quantity:2}),null);assert.equal(act('deposit',{resource:'cell',quantity:1}),null);assert.equal(act('upgrade',{module:'carrier'}),null);assert.equal(campaignCargoCapacity(c),12);assert.equal(act('return'),null);
 assert.equal(start({stone:13}),'cargo-limit');assert.equal(start({stone:12}),null);assert.equal(act('dock'),null);assert.equal(act('clear'),null);assert.equal(act('arrive'),null);assert.equal(c.worlds.origin.players.local.bag.stone,8);assert.equal(c.worlds.rift.players.local.bag.stone,(dest.players.local.bag.stone??0)+12);
 const bad=structuredClone(c);bad.station.modules.warehouse=false;assert.equal(readVolumeCampaign(bad,7),null);bad.station.modules.warehouse=true;bad.station.storage.ore=97;assert.equal(readVolumeCampaign(bad,7),null);
});
