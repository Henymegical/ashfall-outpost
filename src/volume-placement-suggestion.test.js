import test from 'node:test';import assert from 'node:assert/strict';
import {createVolumePlacementSuggestion,volumeBuildSuggestionCells} from './volume-placement-suggestion.js';
import {createPlanetVolume,vlength,vsub} from '../shared/simulation/planet-volume.js';
import {volumePlacementLevel,volumeFootprintsOverlap,validVolumeFootprint,volumeUnitCenter} from '../shared/simulation/volume-grid.js';
import {unit} from '../shared/simulation/factory.js';
test('nearby construction suggestion obeys bounded slices, resets on cursor/revision change, never places a unit',()=>{
 let now=0,calls=0;const scan=createVolumePlacementSuggestion({clock:()=>now,maxChecks:2,maxMs:2,interval:75}),cell={x:3200,y:3008},request={key:'freight:0',cell,kind:'freight',w:64,h:64},expected=volumeBuildSuggestionCells(cell,'freight',64,64)[5];
 const validate=c=>{calls++;return c.x===expected.x&&c.y===expected.y?'':'blocked';};assert.equal(scan.update(request,validate),null);assert.equal(calls,2);assert.equal(scan.update(request,validate),null);assert.equal(calls,2);now=75;assert.equal(scan.update(request,validate),null);assert.equal(calls,4);now=150;assert.deepEqual(scan.update(request,validate),expected);assert.equal(calls,6);now=151;assert.deepEqual(scan.update(request,validate),expected);assert.equal(calls,6);
 const shifted={...request,key:'freight:1',cell:{x:3264,y:3008}};assert.equal(scan.update(shifted,()=> 'blocked'),null);assert.equal(scan.metrics.checks,2);scan.reset();assert.equal(scan.metrics.checks,0);
 const border=volumeBuildSuggestionCells({x:0,y:0},'freight',64,64);assert.ok(border.every(p=>p.x>=0&&p.y>=0&&validVolumeFootprint({...p,w:64,h:64,kind:'freight'})));
});
test('the actual alternate freight pad on seed 1313 is found without relaxing heavy-machine grade',()=>{
 const world=createPlanetVolume(1313),cell={x:3200,y:3008},request={key:'real',cell,kind:'freight',w:64,h:64},props=[unit('relay',2880,3040),unit('crate',3136,3136),unit('furnace',3104,2976),unit('belt',3168,2976),unit('crate',3200,2976),unit('machine',3072,3040)],at=world.mouth.approach;
 const validate=c=>{const p=unit('freight',c.x,c.y,0);return !volumePlacementLevel(world,p)||props.some(u=>volumeFootprintsOverlap(p,u))||vlength(vsub(volumeUnitCenter(world,p),at))>160?'blocked':'';};assert.equal(volumePlacementLevel(world,unit('freight',cell.x,cell.y)),false);
 let now=0,candidate=null;const search=createVolumePlacementSuggestion({clock:()=>now,maxChecks:2,interval:75});for(let i=0;i<30&&!candidate;i++){candidate=search.update(request,validate);now+=75;}assert.ok(candidate);assert.equal(validate(candidate),'');assert.deepEqual([candidate.x,candidate.y],[3232,3008]);console.log('FREIGHT_SUGGESTION',JSON.stringify({seed:1313,from:cell,to:candidate,checked:search.metrics.checks}));
});
