import test from 'node:test';
import assert from 'node:assert/strict';
import {SurfaceCameraRig} from './surface-camera.js';
import {LocalMotion} from '../coop-build/src/coop/net-motion.js';
import {project,withYaw} from './projection.js';
import {createTerrain} from '../shared/simulation/terrain.js';
import {undergroundSeams} from '../shared/simulation/underground-topology.js';
import {restoreJourney,physicalPoint} from '../shared/simulation/world-walk.js';

test('world camera and pending velocity survive both origin changes in all four orientations',()=>{
  const terrain=createTerrain(7);
  for(const yaw of [-30,60,150,240])withYaw(yaw,()=>{
    for(const {a,b,pointA,pointB} of Object.values(undergroundSeams(terrain,1)).filter(v=>v.a)){
      const rig=new SurfaceCameraRig(a,()=>false);
      rig.reset(pointA);
      const screen=(frame,p)=>{
        const q=project(p.x,p.y);
        return [q.x-rig.anchor.x,q.y-frame.height(p.x,p.y)-rig.anchor.y];
      };
      const before=screen(a,pointA);
      rig.rebase(a.offset,b.offset);
      assert.ok(screen(b,pointB).every((v,i)=>Math.abs(v-before[i])<1e-6));
      const motion=new LocalMotion(true);
      motion.reset({...pointA,zone:a.zone,moveAck:1},0);
      motion.pending.push({seq:2},{seq:3});
      motion.append({x:0,y:-1},14);
      const player={...pointB,zone:b.zone,caveSector:1,passageDepth:b.zone==='passage'?1:0,moveAck:2};
      motion.rebase(a,b,player);motion.receive(player,50);
      assert.deepEqual(motion.pending,[{seq:3}]);
      assert.equal(motion.accumulator,14);
      assert.deepEqual(motion.position,pointB);
    }
  });
});

test('round trip a physical save in the middle of a slope and reject wrong elevation or solid rock',()=>{
  const terrain=createTerrain(7),frame=undergroundSeams(terrain,2).upper.b;
  const data={zone:'passage',depth:2,side:'lower',world:physicalPoint(frame,{x:301,y:500})};
  const restore=()=>restoreJourney(terrain,JSON.parse(JSON.stringify(data)),{});
  const p=restore();
  assert.equal(p.passageSide,'lower');assert.equal(p.x,301);assert.equal(p.y,500);
  data.world.z+=1;assert.equal(restore(),undefined);
  data.world=physicalPoint(frame,{x:0,y:500});assert.equal(restore(),undefined);
  assert.equal(restoreJourney(terrain,null,{}),undefined);
});
