// Real completed campaign, paid engineering stock and ordinary surface
// fibre/water supplies. No edits to resources, health or planetary positions.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';import {dirname} from 'node:path';
import {createMatch,addPlayer} from '../shared/simulation/match.js';
import {serializeVolumeMatch} from '../shared/simulation/volume-match.js';
import {RIFT_PROFILE} from '../shared/simulation/volume-rift-facility.js';
import {createVolumeCampaign,campaignRiftSeed,beginCampaignTransit,orbitalCampaignAction,readVolumeCampaign,campaignTraveler,ORBITAL_HEAL,ORBITAL_MEDICAL_COST,ORBITAL_MODULES} from '../shared/simulation/volume-campaign.js';
import {ORBITAL_TERMINALS,createOrbitalWalker,orbitalWalkRoute,stepOrbitalRoute,orbitalTerminalNear,orbitalStationActionAllowed} from '../src/volume-orbital-station.js';
const [sourceFile,output]=process.argv.slice(2);if(!sourceFile||!output)throw Error('Provide actual station medical supplies save and separate output');
const source=JSON.parse(await readFile(sourceFile,'utf8')),root=source.seed,prior=source.players.local.actor.health;
assert.ok(prior>0&&prior<100&&!source.powerOverride&&!source.research.volume.testAccess&&source.research.volume.firstDeparture===1);
const match=createMatch(0,campaignRiftSeed(root),{volume:true,raw:{volumeWorld:{profile:RIFT_PROFILE}}});addPlayer(match,'local');const destination=serializeVolumeMatch(match);
let c=createVolumeCampaign(root,source),p,steps=0;assert.ok(c);c.station={storage:{},visits:0}; // legacy pre-starter station regression
const reload=()=>{c=readVolumeCampaign(JSON.parse(JSON.stringify(c)),root);assert.ok(c);};
function walk(terminal){const route=orbitalWalkRoute(p,ORBITAL_TERMINALS.find(x=>x.id===terminal),c.station.built!==false,c.station.modules);assert.ok(route.length);for(let n=0;n<1500&&route.length;n++){stepOrbitalRoute(p,route,16,c.station.built!==false,c.station.modules);steps++;}assert.equal(route.length,0);assert.equal(orbitalTerminalNear(p,c.station.built!==false,c.station.modules),terminal);}
function act(action,fields={}){assert.ok(orbitalStationActionAllowed(c.transit.phase,orbitalTerminalNear(p,c.station.built!==false,c.station.modules),action==='upgrade'?'upgrade-'+fields.module:action,c.station.built!==false,c.station.modules));const r=orbitalCampaignAction(c,{serial:c.serial,action,...fields});assert.equal(r.error,null);c=r.campaign;reload();}
function begin(cargo={}){const r=beginCampaignTransit(c,{serial:c.serial,from:c.active,save:c.worlds[c.active],destination,cargo});assert.equal(r.error,null);c=r.campaign;reload();p=createOrbitalWalker();act('dock');}
function arrive(){walk('nav');act('clear');act('arrive');}
const hp=()=>c.worlds[c.active].players.local.actor.health;
function rehydrate(){const load=createMatch(0,c.worlds[c.active].seed,{volume:true,raw:c.worlds[c.active]});const a=addPlayer(load,'local');assert.equal(a.health,hp());assert.equal(a.volumeActor.health,hp());return a.health;}
// A real round trip with no treatment does NOT heal the explorer.
begin();assert.equal(campaignTraveler(c).health,prior);arrive();assert.equal(c.active,'rift');assert.equal(rehydrate(),prior);
begin();arrive();assert.equal(c.active,'origin');assert.equal(rehydrate(),prior);assert.deepEqual(c.worlds.origin,source);
const cargo={...ORBITAL_MODULES.medical.cost,...ORBITAL_MEDICAL_COST};for(const [k,n] of Object.entries(cargo))assert.ok(source.players.local.bag[k]>=n,'real carried '+k);
begin(cargo);walk('cargo');for(const [resource,quantity] of Object.entries(cargo))act('deposit',{resource,quantity});walk('engineering');act('upgrade',{module:'medical'});assert.deepEqual(c.station.storage,ORBITAL_MEDICAL_COST);const serial=c.serial;assert.equal(orbitalStationActionAllowed(c.transit.phase,'engineering','medical',true,c.station.modules),false);walk('medical');act('medical');const healed=Math.min(100,prior+ORBITAL_HEAL);assert.equal(campaignTraveler(c).health,healed);assert.deepEqual(c.station.storage,{});assert.equal(c.worlds.origin.players.local.actor.health,prior);assert.equal(orbitalCampaignAction(c,{serial,action:'medical'}).error,'stale-transit');
arrive();assert.equal(c.active,'rift');assert.equal(rehydrate(),healed);for(const [k,n] of Object.entries(cargo))assert.equal(c.worlds.origin.players.local.bag[k],source.players.local.bag[k]-n);assert.deepEqual(c.worlds.origin.units,source.units);assert.deepEqual(c.worlds.origin.volumeWorld,source.volumeWorld);begin();arrive();assert.equal(c.active,'origin');assert.equal(rehydrate(),healed);assert.equal(c.worlds.origin.coreHealth,source.coreHealth);assert.equal(c.worlds.rift.coreHealth,destination.coreHealth);assert.deepEqual(c.worlds.origin.players.local.actor.position,source.players.local.actor.position);
await mkdir(dirname(output),{recursive:true});await writeFile(output,JSON.stringify(c));console.log('ORDINARY_ORBITAL_MEDICAL_PASS',JSON.stringify({root,visits:c.station.visits,deckSteps:steps,healthWithoutTreatment:prior,healthAfterTreatment:healed,paid:cargo,stock:c.station.storage,originCore:c.worlds.origin.coreHealth,riftCore:c.worlds.rift.coreHealth}));
