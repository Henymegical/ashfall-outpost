import test from 'node:test';
import assert from 'node:assert/strict';
import {createTerrain,withTerrain} from './terrain.js';
import {undergroundSeams,worldAddress} from './underground-topology.js';
import {physicalPoint,worldFrame,walkWorld} from './world-walk.js';
import {createMatch,addPlayer,applyCommand,stepMatch} from './match.js';
import {createCave} from './cave.js';
import {withYaw} from './projection.js';

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' != '+b);
test('full-width seam heights and reversible physical travel for every sheet',()=>{
  for(const seed of [54,10000]){
    const terrain=createTerrain(seed);
    withTerrain(terrain,()=>{
      const caves=new Map();
      const access={surface:()=>true,expedition:{stage:'open'},cave:n=>{
        if(!caves.has(n))caves.set(n,createCave(n));
        return caves.get(n);
      }};
      for(let n=1;n<=24;n++){
        const {upper,lower}=undergroundSeams(terrain,n);
        if(n>1){
          const c=access.cave(n-1),id=upper.pointA.gateId;
          if(id!==undefined){c.layout.dug.add(id);c.veins=c.veins.filter(v=>v.id!==id);}
        }
        for(const {a,b,pointA,pointB} of [upper,lower]){
          for(const dx of [-20,-9,0,13,20]){
            const p={x:pointA.x+dx,y:pointA.y},q={x:pointB.x+dx,y:pointB.y};
            const u=physicalPoint(a,p),v=physicalPoint(b,q);
            close(u.x,v.x);close(u.y,v.y);close(u.z,v.z);
            const player={...p,y:p.y+2,zone:a.zone,caveSector:a.depth||1,passageDepth:n};
            for(const sign of [-1,1]){
              const before=physicalPoint(worldFrame(terrain,player),player);
              assert.ok(walkWorld(terrain,player,{x:0,y:sign},16,access));
              close(player.world.y-before.y,sign*3.92);close(player.world.x,before.x);
              assert.ok(Math.abs(player.world.z-before.z)<2);
            }
            close(player.y,p.y+2);assert.equal(player.zone,a.zone);
          }
        }
      }
    });
  }
});
test('queued velocity survives crossing, reversal, and a delayed surface packet',()=>{
  for(const angle of [-30,60,150,240])withYaw(angle,()=>{
    const m=createMatch(0,10000),p=addPlayer(m,'a'),{pointA}=undergroundSeams(m.terrain,1).upper;
    Object.assign(p,pointA,{y:pointA.y+1});
    const send=(seq,y)=>applyCommand(m,p,{type:'move',zone:'surface',epoch:m.epoch,seq,segments:[{ms:50,x:0,y,world:{x:0,y}}]}).error;
    assert.equal(send(1,-1),null);assert.equal(send(2,-1),null);
    stepMatch(m);assert.equal(p.zone,'passage');assert.equal(p.moveAck,1);assert.equal(p.moveQueue.length,1);
    assert.equal(send(3,1),null);stepMatch(m);stepMatch(m);
    assert.equal(p.moveAck,3);close(worldAddress(m.terrain,p.zone,1,p).y,pointA.y-11.25);
    assert.equal(send(4,1),null);stepMatch(m);assert.equal(p.zone,'surface');close(p.y,pointA.y+1);
  });
});

test('a later velocity from another physical passage cannot cross the scoped depth boundary',()=>{
 const m=createMatch(0,7),p=addPlayer(m,'a'),f=undergroundSeams(m.terrain,3).upper.b;
 Object.assign(p,{zone:'passage',passageDepth:3,caveSector:3,x:f.layout.upper.x,y:f.layout.upper.y-50});
 const send=(seq,caveSector)=>applyCommand(m,p,{type:'move',zone:'passage',epoch:m.epoch,seq,caveSector,segments:[{ms:50,x:0,y:-1,world:{x:0,y:-1}}]}).error;
 assert.equal(send(1,2),'wrong-zone');const old=p.y;stepMatch(m);assert.equal(p.y,old);
 assert.equal(send(2,3),null);stepMatch(m);assert.ok(p.y<old);
});
