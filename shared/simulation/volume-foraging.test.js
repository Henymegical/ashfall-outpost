import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,addPlayer,stepMatch} from './match.js';
import {chooseVolumeForageSite} from './volume-foraging.js';
import {surfaceRoundPath,surfaceRoundGround,stepVolumeCombat,projectVolumeEnemy} from './volume-combat.js';
import {createVolumePlayer} from './planet-volume-player.js';
import {volumeUnitCenter} from './volume-grid.js';
import {vadd,vnorm,vscale,vsub,vlength} from './planet-volume.js';
test('the grazer chooses a living local plant, browses without deleting it and flees an approaching explorer',()=>{
 const m=createMatch(0,7,{volume:true}),a=addPlayer(m,'a');stepMatch(m);const w=m.volumeWorld,c=m.volumeCombat;
 const plant=[...m.natureById.values()].find(p=>p.kind==='tree'&&vlength(vsub(volumeUnitCenter(w,p),a.volumeActor.position))>160&&vlength(vsub(volumeUnitCenter(w,p),a.volumeActor.position))<550);assert.ok(plant);
 const e=[...c.enemies.values()].find(e=>!e.cave);assert.ok(e);
 for(const other of [...c.enemies.values()])if(other!==e)c.enemies.delete(other.id);
 const ground=surfaceRoundGround(w,volumeUnitCenter(w,plant)),side=surfaceRoundPath(w,ground,[1,0,0],26).points.at(-1),start=surfaceRoundGround(w,side);
 e.actor=createVolumePlayer(w,{position:vadd(start,vscale(vnorm(start),1.5))});e.home=[...e.actor.position];e.kind='grazer';e.phase='idle';
 const choice=chooseVolumeForageSite(m,e,{territory:105});assert.ok(choice&&m.natureById.get(choice.id)?.kind==='tree');
 const health=plant.hp;
 for(let i=0;i<60&&e.phase!=='forage';i++){m.time+=50;stepVolumeCombat(m,50,()=>{});for(const other of [...c.enemies.values()])if(other!==e)c.enemies.delete(other.id);}
 assert.equal(e.phase,'forage');assert.equal(projectVolumeEnemy(e).phase,'forage');assert.equal(e.moving,false);assert.ok(m.natureById.has(e.forageSite.id));assert.equal(plant.hp,health);
 const at=e.actor.position;a.volumeActor=createVolumePlayer(w,{position:at});a.health=100;
 m.time+=50;stepVolumeCombat(m,50,()=>{});
 assert.equal(e.phase,'idle');assert.equal(e.forageSite,null);assert.equal(a.health,100);
});
