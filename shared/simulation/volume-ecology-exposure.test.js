import test from 'node:test';import assert from 'node:assert/strict';import {createMatch,addPlayer,applyCommand,stepMatch} from './match.js';import {unit,supply} from './factory.js';import {physicalVolumeGridGround} from './volume-grid.js';import {projectVolumeEcology} from './volume-combat.js';import {projectMatch} from '../protocol/match-state.js';import {parseCommand,readSnapshot} from '../protocol/index.js';
test('the projected exposure follows real work and decays during an actual near-core hold',()=>{
 const m=createMatch(0,7,{volume:true}),a=addPlayer(m,'local');a.volumeActor.position=physicalVolumeGridGround(m.volumeWorld,2960,3000,{accurate:true});
 const g=unit('machine',3072,3040),f=Object.assign(unit('furnace',3104,2976),{ore:8});for(const [id,p] of [['g',g],['f',f]]){m.units.push(p);m.unitsById.set(id,p);m.props.push(p);}supply(m.units);
 for(let i=0;i<200;i++)stepMatch(m,50);const rising=projectVolumeEcology(m);assert.equal(rising.state,'rising');assert.ok(rising.exposure>0&&rising.activity>0);
 const snapshot=readSnapshot(projectMatch(m),'local');assert.deepEqual(snapshot.volumeEcology,rising);
 const result=applyCommand(m,a,parseCommand({id:1,type:'industry-hold',hold:true}));assert.equal(result.error,null);assert.equal(result.moved,1);
 for(let i=0;i<400;i++)stepMatch(m,50);const falling=projectVolumeEcology(m);assert.ok(falling.exposure<rising.exposure);assert.ok(['falling','quiet'].includes(falling.state));assert.equal(falling.activity,0);assert.equal(m.phase,'prepare');
});
