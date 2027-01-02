// The source is produced by the real campaign driver stage station-components.
// No resources are injected: charges come from the completed ordinary save.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createVolumeCampaign,campaignRiftSeed,beginCampaignTransit,orbitalCampaignAction,readVolumeCampaign,campaignCargoCapacity,orbitalStorageCapacity} from '../shared/simulation/volume-campaign.js';
import {createMatch,addPlayer} from '../shared/simulation/match.js';
import {serializeVolumeMatch} from '../shared/simulation/volume-match.js';
import {RIFT_PROFILE} from '../shared/simulation/volume-rift-facility.js';
import {createOrbitalWalker,orbitalWalkRoute,stepOrbitalRoute,orbitalTerminalNear,ORBITAL_TERMINALS,orbitalStationActionAllowed} from '../src/volume-orbital-station.js';
const [file,output]=process.argv.slice(2);if(!file||!output)throw Error('Provide actual station-components save and separate output');
const source=JSON.parse(await readFile(file,'utf8')),root=source.seed;assert.ok(!source.powerOverride&&!source.research.volume.testAccess);
const m=createMatch(0,campaignRiftSeed(root),{volume:true,raw:{volumeWorld:{profile:RIFT_PROFILE}}});addPlayer(m,'local');const dest=serializeVolumeMatch(m);
let c=createVolumeCampaign(root,source),p;assert.ok(c);c.station={storage:{},visits:0}; // legacy pre-starter station regression
const reload=()=>{c=readVolumeCampaign(JSON.parse(JSON.stringify(c)),root);assert.ok(c);};
const walk=id=>{const route=orbitalWalkRoute(p,ORBITAL_TERMINALS.find(t=>t.id===id),c.station.built!==false,c.station.modules);assert.ok(route.length);for(let n=0;n<1200&&route.length;n++)stepOrbitalRoute(p,route,16,c.station.built!==false,c.station.modules);assert.equal(route.length,0);assert.equal(orbitalTerminalNear(p,c.station.built!==false,c.station.modules),id);};
const act=(action,fields={})=>{assert.ok(orbitalStationActionAllowed(c.transit.phase,orbitalTerminalNear(p,c.station.built!==false,c.station.modules),action==='upgrade'?'upgrade-'+fields.module:action,c.station.built!==false,c.station.modules));const r=orbitalCampaignAction(c,{serial:c.serial,action,...fields});assert.equal(r.error,null);c=r.campaign;reload();};
const begin=cargo=>{const r=beginCampaignTransit(c,{serial:c.serial,from:c.active,save:c.worlds[c.active],destination:dest,cargo});assert.equal(r.error,null);c=r.campaign;reload();p=createOrbitalWalker();act('dock');};
const upgrade=(cargo,module)=>{begin(cargo);walk('cargo');for(const [resource,quantity] of Object.entries(cargo))act('deposit',{resource,quantity});walk('engineering');act('upgrade',{module});assert.equal(orbitalCampaignAction(c,{serial:c.serial,action:'upgrade',module}).error,'already-installed');walk('dock');act('return');};
upgrade({iron:4,metal:2},'warehouse');assert.equal(orbitalStorageCapacity(c.station),96);
upgrade({mechanism:2,cell:1},'carrier');assert.equal(campaignCargoCapacity(c),12);
begin({stone:12});walk('warehouse');act('deposit',{resource:'stone',quantity:2});assert.equal(c.station.storage.stone,2);walk('carrier');act('withdraw',{resource:'stone',quantity:2});assert.equal(c.station.storage.stone,undefined);assert.equal(c.transit.cargo.stone,12);walk('nav');act('clear');act('arrive');assert.equal(c.active,'rift');
for(const [k,n] of Object.entries({iron:4,metal:2,mechanism:2,cell:1,stone:12}))assert.equal(c.worlds.origin.players.local.bag[k],source.players.local.bag[k]-n);
assert.equal(c.worlds.rift.players.local.bag.stone,(dest.players.local.bag.stone??0)+12);assert.deepEqual(c.worlds.origin.units,source.units);assert.deepEqual(c.worlds.origin.volumeWorld,source.volumeWorld);assert.deepEqual(c.station.storage,{});
await writeFile(output,JSON.stringify(c));console.log('ORDINARY_STATION_UPGRADE_PASS',JSON.stringify({root,rift:campaignRiftSeed(root),visits:c.station.visits,storage:orbitalStorageCapacity(c.station),cargo:campaignCargoCapacity(c),modules:c.station.modules,originCore:c.worlds.origin.coreHealth,riftCore:c.worlds.rift.coreHealth,delivered:12,debited:{iron:4,metal:2,mechanism:2,cell:1}}));
