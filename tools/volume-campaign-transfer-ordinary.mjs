// Run only with an ordinary, actually completed seed save from the campaign driver.
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createVolumeCampaign,transferCampaign,campaignRiftSeed,readVolumeCampaign} from '../shared/simulation/volume-campaign.js';
import {createMatch,addPlayer} from '../shared/simulation/match.js';
import {serializeVolumeMatch} from '../shared/simulation/volume-match.js';
import {RIFT_PROFILE} from '../shared/simulation/volume-rift-facility.js';
const file=process.argv[2];if(!file)throw Error('Provide an actual departed ordinary save');
const origin=JSON.parse(await readFile(file,'utf8')),root=origin.seed,c=createVolumeCampaign(root,origin);assert.ok(c);assert.ok(!origin.powerOverride&&!origin.research.volume.testAccess);
const seed=campaignRiftSeed(root),m=createMatch(0,seed,{volume:true,raw:{volumeWorld:{profile:RIFT_PROFILE}}});addPlayer(m,'local');const dest=serializeVolumeMatch(m),cargo={stone:8},before=origin.players.local.bag.stone,target=dest.players.local.bag.stone;assert.ok(before>=8);
const sent=transferCampaign(c,{serial:0,from:'origin',save:origin,destination:dest,cargo});assert.equal(sent.error,null);
const s=readVolumeCampaign(JSON.parse(JSON.stringify(sent.campaign)),root);assert.equal(s.active,'rift');assert.equal(s.worlds.origin.players.local.bag.stone,before-8);assert.equal(s.worlds.rift.players.local.bag.stone,target+8);assert.equal(s.worlds.origin.research.volume.firstDeparture,1);assert.deepEqual(s.worlds.origin.volumeWorld,origin.volumeWorld);assert.deepEqual(s.worlds.origin.units,origin.units);
assert.equal(transferCampaign(s,{serial:0,from:'origin',save:origin,destination:dest,cargo}).error,'stale-travel');
const back=transferCampaign(s,{serial:1,from:'rift',save:s.worlds.rift,cargo:{stone:3}});assert.equal(back.error,null);assert.equal(back.campaign.active,'origin');assert.equal(back.campaign.worlds.origin.players.local.bag.stone,before-5);assert.equal(back.campaign.worlds.rift.players.local.bag.stone,target+5);assert.deepEqual(back.campaign.worlds.origin.units,origin.units);
console.log('ORDINARY_CAMPAIGN_TRANSFER_PASS',JSON.stringify({root,rift:seed,originCore:back.campaign.worlds.origin.coreHealth,riftCore:back.campaign.worlds.rift.coreHealth,originStone:back.campaign.worlds.origin.players.local.bag.stone,riftStone:back.campaign.worlds.rift.players.local.bag.stone,ledger:back.campaign.ledger,firstDeparture:back.campaign.worlds.origin.research.volume.firstDeparture}));

// The actual completed source also exercises the new orbital stop, including
// reload while docked and a persistent station storage shipment both ways.
const {beginCampaignTransit,orbitalCampaignAction}=await import('../shared/simulation/volume-campaign.js');let orbit=beginCampaignTransit({...c,station:{storage:{},visits:0}},{serial:0,from:'origin',save:origin,destination:dest,cargo:{stone:8}}).campaign;
const act=(action,fields={})=>{const r=orbitalCampaignAction(orbit,{serial:orbit.serial,action,...fields});assert.equal(r.error,null);orbit=readVolumeCampaign(JSON.parse(JSON.stringify(r.campaign)),root);assert.ok(orbit);};
assert.equal(orbit.worlds.origin.players.local.bag.stone,before-8);assert.equal(orbit.worlds.rift.players.local.bag.stone,target);act('dock');act('deposit',{resource:'stone',quantity:3});act('clear');act('arrive');assert.equal(orbit.worlds.rift.players.local.bag.stone,target+5);assert.equal(orbit.station.storage.stone,3);
orbit=beginCampaignTransit(orbit,{serial:orbit.serial,from:'rift',save:orbit.worlds.rift,cargo:{stone:2}}).campaign;act('dock');act('withdraw',{resource:'stone',quantity:3});act('clear');act('arrive');assert.equal(orbit.active,'origin');assert.equal(orbit.worlds.origin.players.local.bag.stone,before-3);assert.equal(orbit.worlds.rift.players.local.bag.stone,target+3);assert.deepEqual(orbit.station.storage,{});assert.deepEqual(orbit.worlds.origin.units,origin.units);assert.deepEqual(orbit.worlds.origin.volumeWorld,origin.volumeWorld);
console.log('ORDINARY_ORBITAL_STAGING_PASS',JSON.stringify({root,rift:seed,visits:orbit.station.visits,originStone:orbit.worlds.origin.players.local.bag.stone,riftStone:orbit.worlds.rift.players.local.bag.stone,ledger:orbit.ledger,firstDeparture:orbit.worlds.origin.research.volume.firstDeparture}));
