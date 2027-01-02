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
const legacyCampaign=(root,source)=>({...createVolumeCampaign(root,source),station:{storage:{},visits:0}});
test('orbital staging escrows cargo, persists the intermediate stop and forbids stale world writes',()=>{
 const {source,dest}=fixture(),c=legacyCampaign(7,source),start=beginCampaignTransit(c,{serial:0,from:'origin',save:source,destination:dest,cargo:{iron:8}});assert.equal(start.error,null);
 let state=readVolumeCampaign(JSON.parse(JSON.stringify(start.campaign)),7);assert.equal(state.active,'origin');assert.equal(state.worlds.origin.players.local.bag.iron,4);assert.equal(state.worlds.rift.players.local.bag.iron,0);assert.deepEqual(state.transit.cargo,{iron:8});assert.equal(state.ledger.length,0);
 const action=(a,extra={})=>{const result=orbitalCampaignAction(state,{serial:state.serial,action:a,...extra});assert.equal(result.error,null);state=readVolumeCampaign(JSON.parse(JSON.stringify(result.campaign)),7);assert.ok(state);};
 assert.equal(updateCampaignWorld(state,'origin',source),null);assert.equal(transferCampaign(state,{serial:state.serial,from:'origin',save:source,destination:dest,cargo:{iron:4}}).error,'transit-active');assert.equal(orbitalCampaignAction(state,{serial:0,action:'dock'}).error,'stale-transit');assert.equal(orbitalCampaignAction(state,{serial:state.serial,action:'arrive'}).error,'wrong-phase');
 action('dock');assert.equal(state.station.visits,1);action('deposit',{resource:'iron',quantity:5});assert.deepEqual(state.station.storage,{iron:5});assert.deepEqual(state.transit.cargo,{iron:3});action('withdraw',{resource:'iron',quantity:2});action('clear');assert.equal(orbitalCampaignAction(state,{serial:state.serial,action:'withdraw',resource:'iron',quantity:1}).error,'wrong-phase');action('arrive');assert.equal(state.active,'rift');assert.equal(state.transit,null);assert.equal(state.worlds.rift.players.local.bag.iron,5);assert.equal(state.worlds.origin.players.local.bag.iron,4);assert.equal(state.station.storage.iron,3);assert.equal(state.station.storage.iron+state.worlds.origin.players.local.bag.iron+state.worlds.rift.players.local.bag.iron,12);
 const back=beginCampaignTransit(state,{serial:state.serial,from:'rift',save:state.worlds.rift,cargo:{iron:4}});assert.equal(back.error,null);state=back.campaign;action('dock');action('withdraw',{resource:'iron',quantity:3});action('clear');action('arrive');assert.equal(state.active,'origin');assert.equal(state.worlds.origin.players.local.bag.iron,11);assert.equal(state.worlds.rift.players.local.bag.iron,1);assert.deepEqual(state.station.storage,{});
});
test('orbital cancellation returns only remaining cargo and station limits are enforced',()=>{
 const {source,dest}=fixture(),c=legacyCampaign(7,source);let x=beginCampaignTransit(c,{serial:0,from:'origin',save:source,destination:dest,cargo:{iron:8}}).campaign;
 const act=(action,fields={})=>{const r=orbitalCampaignAction(x,{serial:x.serial,action,...fields});if(!r.error)x=r.campaign;return r.error;};
 assert.equal(act('dock'),null);assert.equal(act('deposit',{resource:'iron',quantity:2}),null);assert.equal(act('withdraw',{resource:'iron',quantity:3}),'insufficient-cargo');assert.equal(act('deposit',{resource:'medgel',quantity:1}),'invalid-cargo');
 assert.equal(act('return'),null);assert.equal(x.active,'origin');assert.equal(x.worlds.origin.players.local.bag.iron,10);assert.equal(x.station.storage.iron,2);assert.equal(x.worlds.rift.players.local.bag.iron,0);
 const malformed=structuredClone(x);malformed.station.storage.iron=ORBITAL_STORAGE_LIMIT+1;assert.equal(readVolumeCampaign(malformed,7),null);
});

import {campaignCargoCapacity,orbitalStorageCapacity} from './volume-campaign.js';
test('station engineering is optional, paid from station stock, persistent and capacity bounded',()=>{
 const {source,dest}=fixture();source.players.local.bag={...source.players.local.bag,iron:20,metal:2,mechanism:2,cell:1,stone:20};
 let c=legacyCampaign(7,source);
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

import {campaignTraveler,ORBITAL_MEDICAL_COST,ORBITAL_HEAL} from './volume-campaign.js';
test('one traveller keeps health, field gear and tool mode through independent worlds and legacy orbital reload',()=>{
 const {source,dest}=fixture();source.players.local.actor.health=52;source.volumeActors.local.health=52;source.players.local.gear={suit:2,cutter:1};source.players.local.equipped=false;dest.players.local.gear={suit:0,cutter:2};
 let c=legacyCampaign(7,source);const rawDest=JSON.parse(JSON.stringify(dest)),sourcePosition=structuredClone(source.players.local.actor.position);
 const start=(destination)=>{const r=beginCampaignTransit(c,{serial:c.serial,from:c.active,save:c.worlds[c.active],destination,cargo:{}});assert.equal(r.error,null);c=r.campaign;};
 const act=(action,fields={})=>{const r=orbitalCampaignAction(c,{serial:c.serial,action,...fields});assert.equal(r.error,null);c=readVolumeCampaign(JSON.parse(JSON.stringify(r.campaign)),7);assert.ok(c);};
 start(dest);assert.deepEqual(c.worlds.rift,rawDest,'unvisited world frozen until actual arrival');assert.equal(campaignTraveler(c).health,52);delete c.transit.traveler;assert.ok(readVolumeCampaign(c,7),'old mid-transit save still works');act('dock');assert.equal(campaignTraveler(c).health,52);act('clear');act('arrive');
 assert.equal(c.worlds.rift.players.local.actor.health,52);assert.equal(c.worlds.rift.volumeActors.local.health,52);assert.deepEqual(c.worlds.rift.players.local.gear,{suit:2,cutter:2},'do not erase a legitimately paid legacy upgrade');assert.equal(c.worlds.rift.players.local.equipped,false);assert.deepEqual(c.worlds.rift.players.local.actor.position,dest.players.local.actor.position);
 assert.deepEqual(c.worlds.origin,JSON.parse(JSON.stringify(source)),'inactive source untouched');const damaged=structuredClone(c.worlds.rift);damaged.players.local.actor.health=37;damaged.volumeActors.local.health=37;damaged.players.local.gear.cutter=3;c=updateCampaignWorld(c,'rift',damaged);start();act('dock');act('clear');act('arrive');assert.equal(c.worlds.origin.players.local.actor.health,37);assert.equal(c.worlds.origin.volumeActors.local.health,37);assert.deepEqual(c.worlds.origin.players.local.actor.position,sourcePosition);assert.deepEqual(c.worlds.origin.players.local.gear,{suit:2,cutter:3});assert.deepEqual(c.worlds.origin.players.local.bag,source.players.local.bag);
});
test('medical module treatment spends finite station stock, persists in transit, and cannot be repeated from a stale window',()=>{
 const {source,dest}=fixture();source.players.local.actor.health=62;source.volumeActors.local.health=62;Object.assign(source.players.local.bag,{iron:3,metal:2,cell:1,fiber:2,water:2});let c=legacyCampaign(7,source);
 const start=beginCampaignTransit(c,{serial:0,from:'origin',save:source,destination:dest,cargo:{iron:2,metal:2,cell:1,fiber:1,water:1}});assert.equal(start.error,null);c=start.campaign;
 const act=(action,fields={})=>{const r=orbitalCampaignAction(c,{serial:c.serial,action,...fields});if(!r.error)c=readVolumeCampaign(JSON.parse(JSON.stringify(r.campaign)),7);assert.ok(c);return r.error;};
 assert.equal(act('medical'),'wrong-phase');assert.equal(act('dock'),null);assert.equal(act('medical'),'missing-module');for(const [resource,quantity] of Object.entries(c.transit.cargo))assert.equal(act('deposit',{resource,quantity}),null);
 assert.equal(act('upgrade',{module:'medical'}),null);assert.equal(c.station.modules.medical,true);assert.deepEqual(c.station.storage,ORBITAL_MEDICAL_COST);const serial=c.serial;assert.equal(act('medical'),null);assert.equal(campaignTraveler(c).health,62+ORBITAL_HEAL);assert.deepEqual(c.station.storage,{});assert.equal(c.worlds.origin.players.local.actor.health,62,'medical treatment affects traveller not frozen planet');assert.equal(orbitalCampaignAction(c,{serial,action:'medical'}).error,'stale-transit');assert.equal(act('medical'),'insufficient-cargo');
 const malformed=structuredClone(c);malformed.transit.traveler.health=200;assert.equal(readVolumeCampaign(malformed,7),null);assert.equal(act('clear'),null);assert.equal(act('medical'),'wrong-phase');assert.equal(act('arrive'),null);assert.equal(c.worlds.rift.players.local.actor.health,87);assert.equal(c.worlds.rift.volumeActors.local.health,87);assert.equal(c.worlds.origin.players.local.actor.health,62);assert.equal(c.worlds.origin.players.local.bag.fiber,1);
});

test('direct migration travel preserves actual survivor and blocks dead departure',()=>{
 const {source,dest}=fixture();source.players.local.actor.health=21;source.volumeActors.local.health=21;source.players.local.gear={suit:1,cutter:2};let c=legacyCampaign(7,source);const sent=transferCampaign(c,{serial:0,from:'origin',save:source,destination:dest,cargo:{}});assert.equal(sent.error,null);assert.equal(sent.campaign.worlds.rift.players.local.actor.health,21);assert.deepEqual(sent.campaign.worlds.rift.players.local.gear,{suit:1,cutter:2});
 const dead=structuredClone(source);dead.players.local.actor.health=0;dead.volumeActors.local.health=0;assert.equal(transferCampaign(c,{serial:0,from:'origin',save:dead,destination:dest,cargo:{}}).error,'traveler-incapacitated');assert.equal(beginCampaignTransit(c,{serial:0,from:'origin',save:dead,destination:dest,cargo:{}}).error,'traveler-incapacitated');assert.equal(c.worlds.origin.players.local.actor.health,21);
});
test('fully healthy traveller spends nothing, and treatment survives cancellation without touching the destination world',()=>{
 const {source,dest}=fixture();source.players.local.actor.health=96;source.volumeActors.local.health=96;Object.assign(source.players.local.bag,{fiber:2,water:2});let c=legacyCampaign(7,source);c.station={storage:{},visits:2,modules:{medical:true}};
 c=beginCampaignTransit(c,{serial:0,from:'origin',save:source,destination:dest,cargo:{fiber:2,water:2}}).campaign;const act=(action,fields={})=>{const r=orbitalCampaignAction(c,{serial:c.serial,action,...fields});if(!r.error)c=r.campaign;return r.error;};assert.equal(act('dock'),null);assert.equal(act('deposit',{resource:'fiber',quantity:2}),null);assert.equal(act('deposit',{resource:'water',quantity:2}),null);assert.equal(act('medical'),null);assert.equal(campaignTraveler(c).health,100);const prior=JSON.stringify(c);assert.equal(act('medical'),'already-healthy');assert.equal(JSON.stringify(c),prior);assert.equal(act('return'),null);assert.equal(c.worlds.origin.players.local.actor.health,100);assert.deepEqual(c.worlds.rift,JSON.parse(JSON.stringify(dest)));assert.deepEqual(c.station.storage,{fiber:1,water:1});
});

import {campaignRiftArchiveStatus} from './volume-campaign.js';
test('orbital archive accepts actual completed Rift survey data once and independently records the later lower gallery',()=>{
 const {source,dest}=fixture();let c=legacyCampaign(7,source);const begin=()=>{const r=beginCampaignTransit(c,{serial:c.serial,from:c.active,save:c.worlds[c.active],destination:dest,cargo:{}});assert.equal(r.error,null);c=r.campaign;};const act=(action)=>{const r=orbitalCampaignAction(c,{serial:c.serial,action});if(!r.error)c=readVolumeCampaign(JSON.parse(JSON.stringify(r.campaign)),7);assert.ok(c);return r.error;};const arrive=()=>{assert.equal(act('clear'),null);assert.equal(act('arrive'),null);};
 begin();assert.equal(act('archive'),'wrong-phase');assert.equal(act('dock'),null);assert.equal(act('archive'),'no-survey');arrive();assert.equal(c.active,'rift');
 const researched=structuredClone(c.worlds.rift);for(const k of ['pumpUsed','archiveCleared','archive','gallery','complete'])researched.riftHydrology.progress[k]=true;c=updateCampaignWorld(c,'rift',researched);begin();assert.equal(act('dock'),null);assert.deepEqual(campaignRiftArchiveStatus(c),{survey:false,lower:false,availableSurvey:true,availableLower:false,pending:true});
 const worlds=structuredClone(c.worlds),bag=structuredClone(c.station.storage),serial=c.serial;assert.equal(act('archive'),null);assert.deepEqual(c.station.archive,{survey:true,lower:false});assert.deepEqual(c.worlds,worlds);assert.deepEqual(c.station.storage,bag);assert.equal(orbitalCampaignAction(c,{serial,action:'archive'}).error,'stale-transit');assert.equal(act('archive'),'already-archived');arrive();assert.equal(c.active,'origin');assert.ok(campaignRiftArchiveStatus(c).survey);
 // Existing completed survey returns remain in the archive after travel.
 begin();assert.equal(act('dock'),null);assert.equal(act('archive'),'already-archived');arrive();const extension=structuredClone(c.worlds.rift);for(const k of ['started','cleared','sample','complete'])extension.riftHydrology.extension[k]=true;c=updateCampaignWorld(c,'rift',extension);begin();assert.equal(act('dock'),null);assert.ok(campaignRiftArchiveStatus(c).availableLower);assert.equal(act('archive'),null);assert.deepEqual(c.station.archive,{survey:true,lower:true});assert.equal(act('clear'),null);assert.equal(act('archive'),'wrong-phase');assert.equal(act('arrive'),null);assert.deepEqual(c.station.archive,{survey:true,lower:true});
 const bad=structuredClone(c);bad.station.archive={survey:false,lower:true};assert.equal(readVolumeCampaign(bad,7),null);
});

import {ORBITAL_STARTER_COST,campaignNeedsStarter} from './volume-campaign.js';
test('first orbital module must be paid from the ground bag, deployed once, and survives reload',()=>{
 const {source,dest}=fixture();const initial=createVolumeCampaign(7,source);
 const attempt=(save,cargo={})=>beginCampaignTransit(initial,{serial:0,from:'origin',save,destination:dest,cargo});
 assert.equal(campaignNeedsStarter(initial),true);assert.equal(attempt(source).error,'starter-components');
 Object.assign(source.players.local.bag,ORBITAL_STARTER_COST);
 assert.equal(attempt(source,{metal:1}).error,'starter-components','cargo cannot consume reserved kit');
 let c=attempt(source,{iron:4}).campaign;assert.ok(c);assert.equal(c.station.built,false);assert.equal(orbitalStorageCapacity(c.station),0);
 for(const k of Object.keys(ORBITAL_STARTER_COST))assert.equal(c.worlds.origin.players.local.bag[k],0);
 const act=(action,fields={})=>{const r=orbitalCampaignAction(c,{serial:c.serial,action,...fields});if(!r.error)c=readVolumeCampaign(JSON.parse(JSON.stringify(r.campaign)),7);assert.ok(c);return r.error;};
 assert.equal(act('dock'),'starter-required');assert.equal(act('clear'),'starter-required');assert.equal(act('deposit',{resource:'iron',quantity:1}),'starter-required');
 assert.equal(act('return'),null);assert.equal(campaignNeedsStarter(c),true);assert.equal(c.worlds.origin.players.local.bag.iron,12);
 for(const [k,n] of Object.entries(ORBITAL_STARTER_COST))assert.equal(c.worlds.origin.players.local.bag[k],n);
 c=beginCampaignTransit(c,{serial:c.serial,from:'origin',save:c.worlds.origin,cargo:{iron:4}}).campaign;
 assert.equal(act('deploy'),null);assert.equal(c.station.built,true);assert.equal(c.station.visits,1);assert.equal(orbitalStorageCapacity(c.station),24);assert.equal(act('deploy'),'wrong-phase');
 assert.equal(act('deposit',{resource:'iron',quantity:2}),null);assert.equal(act('clear'),null);assert.equal(act('arrive'),null);assert.equal(c.active,'rift');assert.equal(c.worlds.rift.players.local.bag.iron,2);
 for(const k of Object.keys(ORBITAL_STARTER_COST))assert.equal(c.worlds.origin.players.local.bag[k],0);
 c=beginCampaignTransit(c,{serial:c.serial,from:'rift',save:c.worlds.rift}).campaign;assert.equal(act('dock'),null);assert.equal(act('return'),null);assert.equal(c.station.storage.iron,2);assert.equal(c.station.visits,2);
});
