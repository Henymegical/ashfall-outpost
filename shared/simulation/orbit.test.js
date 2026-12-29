import {worldShot} from './shot.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {Orbit,project,unproject,withYaw,reproject,BASE_YAW} from './projection.js';
import {projectSurface,unprojectSurface,surfaceDirection} from './terrain.js';

test('orbit lands exactly on four views and keeps cell picking reversible on ramps',()=>{
  const orbit=new Orbit();
  for(let i=1;i<=4;i++){
    orbit.turn(1);
    while(orbit.advance(16)){
      withYaw(orbit.yaw,()=>{
        for(const [x,y] of [[1120,1010],[1216,1088],[832,800],[1456,464],[480,1184]]){
          const p=projectSurface(x,y),q=unprojectSurface(p.x,p.y);
          assert.ok(Math.hypot(q.x-x,q.y-y)<.001);
          assert.equal(Math.floor(q.x/32),Math.floor(x/32));
          const u=project(x,y),v=unproject(u.x,u.y);
          assert.ok(Math.hypot(v.x-x,v.y-y)<1e-8);
          const base=reproject(u,orbit.yaw,BASE_YAW);
          assert.ok(Math.abs(base.x-withYaw(BASE_YAW,()=>project(x,y).x))<1e-8);
        }
        const d=surfaceDirection(1120,1010,1,0);
        assert.ok(Math.abs(project(d.x,d.y).y)<1e-7);
      });
    }
    assert.equal(orbit.yaw,BASE_YAW+90*i);
  }
});

test('clicking the player itself cannot select an unrelated target on a zero-length ray',()=>{
  const player={x:1120,y:1010},enemy={x:1500,y:1550},weapon={range:400};
  for(const aim of [player,{x:NaN,y:0}]){
    const {round,facing}=worldShot(player,aim,[enemy],weapon,0);
    assert.equal(round.enemy,null);
    assert.equal(round.finish.x,player.x);
    assert.equal(round.finish.y,player.y);
    assert.ok(Number.isFinite(facing.x)&&Number.isFinite(facing.y));
  }
});
