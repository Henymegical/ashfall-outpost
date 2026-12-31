import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlanetVolume,sampleVolumeDensity,serializePlanetVolume} from './planet-volume.js';
import {createVolumePlayer} from './planet-volume-player.js';
import {unit,supply,tick} from './factory.js';
import {volumeDrillTarget} from './volume-industry.js';
import {VOLUME_GRID_SPAWN} from './volume-grid.js';
import {totalCargo} from './inventory.js';
test('an actual powered Ashfall drill removes world rock and emits only the physical finite reward',()=>{
 const world=createPlanetVolume(7),p=Object.assign(unit('drill',VOLUME_GRID_SPAWN.x+128,VOLUME_GRID_SPAWN.y+64),{volumeGrid:true}),units=[p],match={volumeWorld:world,volumeUpdates:new Set(),volumeRevision:0};
 supply(units,true);const target=volumeDrillTarget(world,p),before=sampleVolumeDensity(world,target.point);assert.ok(before>0);
 tick(units,3999,[],match);assert.equal(world.edits.size,0);tick(units,1,[],match);
 assert.ok(world.edits.size>0);assert.ok(sampleVolumeDensity(world,target.point)<0);assert.ok(totalCargo(p)>0&&totalCargo(p)<=8);
 const count=world.edits.size;tick(units,100000,[],match);assert.equal(world.edits.size,count,'full or nonempty output cannot destroy more material');
 const copy=createPlanetVolume(7,serializePlanetVolume(world));assert.equal(sampleVolumeDensity(copy,target.point),sampleVolumeDensity(world,target.point));
});
