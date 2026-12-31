import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,addPlayer,setConnected,applyCommand,stepMatch} from './match.js';
import {projectVolumeActor} from './volume-match.js';
import {retireVolumeMovement} from './volume-input.js';
import {vlength,vsub} from './planet-volume.js';

test('movement retirement reports the last received sequence and does not replay stale movement after reconnect',()=>{
 const match=createMatch(0,7,{volume:true}),a=addPlayer(match,'a');
 for(let seq=1;seq<=6;seq++)applyCommand(match,a,{type:'volume-move',seq,x:0,y:1,yaw:0});
 stepMatch(match);assert.equal(a.volumeAck,1);setConnected(a,false);
 assert.equal(projectVolumeActor(a).ack,6);assert.equal(a.volumeQueue.length,0);
 setConnected(a,true);const stopped=[...a.volumeActor.position];for(let i=0;i<5;i++)stepMatch(match);
 assert.ok(vlength(vsub(stopped,a.volumeActor.position))<2);
 applyCommand(match,a,{type:'volume-move',seq:7,x:0,y:1,yaw:0});stepMatch(match);assert.equal(a.volumeAck,7);
});
test('respawn cancels queued movement, jumping, mining and terraforming but preserves monotonic ack',()=>{
 const match=createMatch(0,7,{volume:true}),a=addPlayer(match,'a');
 for(let seq=1;seq<=4;seq++)applyCommand(match,a,{type:'volume-move',seq,x:1,y:0,yaw:0,jump:true});
 a.volumeMine={elapsed:100};a.volumeTerraform={elapsed:100};retireVolumeMovement(a);
 assert.equal(a.volumeAck,4);assert.equal(a.moveAck,4);assert.equal(a.volumeMove.jump,false);assert.equal(a.volumeMine,null);assert.equal(a.volumeTerraform,null);
 assert.equal(a.volumeQueue.length,0);assert.equal(a.moving,false);
 // A late duplicate cannot restart the retired movement.
 applyCommand(match,a,{type:'volume-move',seq:4,x:1,y:0,yaw:0});stepMatch(match);assert.equal(a.moving,false);assert.equal(a.volumeAck,4);
});

import {createVolumePlayer} from './planet-volume-player.js';
import {stepVolumeCombat} from './volume-combat.js';
test('a real lethal cave encounter retires movement and interaction before the character respawns',()=>{
 const m=createMatch(0,7,{volume:true}),a=addPlayer(m,'a');a.volumeActor=createVolumePlayer(m.volumeWorld,{position:m.volumeWorld.mouth.chamber});
 for(let i=0;i<5;i++)stepMatch(m);
 const e=[...m.volumeCombat.enemies.values()].find(e=>e.cave);assert.ok(e);
 for(const other of [...m.volumeCombat.enemies.values()])if(other!==e)m.volumeCombat.enemies.delete(other.id);
 e.kind='burrower';e.phase='charge';e.chargeUntil=m.time;e.aim=e.actor.frame.forward;e.chargeHits=new Set();
 a.volumeActor=createVolumePlayer(m.volumeWorld,{position:e.actor.position});a.health=100;m.time+=50;stepVolumeCombat(m,50,()=>{});assert.equal(e.attackType,'pulse');
 a.volumeActor=createVolumePlayer(m.volumeWorld,{position:e.actor.position,health:1});a.health=1;
 for(let seq=1;seq<=4;seq++)applyCommand(m,a,{type:'volume-move',seq,x:1,y:0,yaw:0,jump:true});
 a.volumeMine={elapsed:100};a.volumeTerraform={elapsed:100};m.time=e.windupUntil+1;stepVolumeCombat(m,50,()=>{});
 assert.equal(a.health,100);assert.equal(a.volumeAck,4);assert.equal(a.volumeQueue.length,0);assert.equal(a.volumeMine,null);assert.equal(a.volumeTerraform,null);
 assert.equal(a.volumeMove.jump,false);assert.ok(vlength(vsub(a.volumeActor.position,e.actor.position))>100);
});
