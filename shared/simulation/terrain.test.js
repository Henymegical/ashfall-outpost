import test from 'node:test';
import assert from 'node:assert/strict';
import {project,unproject} from './projection.js';
import {terrainHeight,projectSurface,unprojectSurface,surfaceDirection,surfaceFootprint,surfaceBounds,isLevelFootprint,terrainLineClear,CAVE_MOUTH} from './terrain.js';
import {createMatch,addPlayer,applyCommand,stepMatch} from './match.js';
import {canStand,createProps} from './world.js';
import {unit} from './factory.js';
import {placementError} from './actions.js';
import {fireCarbine,carbine} from './combat.js';

test('surface contains upper terrace and basin while initial base remains level',()=>{
  assert.equal(terrainHeight(1120,1010),0);
  assert.equal(terrainHeight(320,1376),-72);
  assert.equal(terrainHeight(1600,400),96);
  assert.equal(terrainHeight(1120,544),72);
  assert.ok(terrainHeight(800,800)<0);
  assert.ok(isLevelFootprint(1088,832,128,128));
  assert.ok(isLevelFootprint(1024,1088,64,32));
});
test('projection and picking invert on and between all terrace heights',()=>{
  for(let x=0;x<=2240;x+=27)for(let y=0;y<=1920;y+=31){
    const p=projectSurface(x,y),q=unprojectSurface(p.x,p.y);
    assert.ok(Math.hypot(q.x-x,q.y-y)<.0001,'round trip '+x+','+y);
  }
  const b=surfaceBounds(2240,1920);
  assert.ok(b.left<=0&&b.top<0&&b.right>2000&&b.bottom>1000);
});
test('build grid follows ramp instead of projecting a flat plane',()=>{
  const a=surfaceFootprint(1408,864,64,64),z=terrainHeight(1408,864);
  assert.equal(a.length,8);
  assert.ok(Math.abs(a[0].y-project(1408,864).y+z)<1e-8);
  assert.ok(!isLevelFootprint(1408,864,64,64));
});
test('screen-direction movement remains intuitive on slopes',()=>{
  const x=1500,y=1000,p=projectSurface(x,y);
  const a=surfaceDirection(x,y,1,0),b=projectSurface(x+a.x*.5,y+a.y*.5);
  assert.ok(b.x>p.x&&Math.abs(b.y-p.y)<.06);
});
test('server accepts construction on positive and negative terraces, rejects slopes',()=>{
  const m=createMatch(),p=addPlayer(m,'p');
  for(const [x0,y0,height] of [[1600,256,96],[256,1280,-72]]){
    let chosen=null;
    for(let x=x0;x<x0+256&&!chosen;x+=32)for(let y=y0;y<y0+256&&!chosen;y+=32){
      const b=unit('belt',x,y),pos={x:x-16,y:y+16};
      if(terrainHeight(x+16,y+16)===height&&canStand(pos.x,pos.y,m.props)&&!placementError({x,y},b,pos,m.props,m.oreCells))chosen={x,y,pos};
    }
    assert.ok(chosen,'valid build cell on terrace '+height);
    Object.assign(p,chosen.pos);
    assert.equal(applyCommand(m,p,{type:'build',kind:'belt',x:chosen.x,y:chosen.y,dir:0,portLane:0}).error,null);
  }
  p.x=1400;p.y=880;
  assert.equal(applyCommand(m,p,{type:'build',kind:'belt',x:1408,y:864,dir:0,portLane:0}).error,'uneven-ground');
  assert.ok(m.props.some(o=>o.kind===CAVE_MOUTH.kind));
});
test('elevated targets use the same height projection in combat',()=>{
  const position={x:1700,y:500},enemy={x:1760,y:530,health:3};
  const aim=projectSurface(enemy.x,enemy.y);aim.y-=9;
  const {round}=fireCarbine(position,aim,[enemy],carbine,100);
  assert.equal(round.enemy,enemy);
  assert.ok(round.origin.y<project(position.x,position.y).y-96);
});
test('uphill visibly slows forward travel relative to downhill on the same ramp',()=>{
  const x=1500,y=500,p=projectSurface(x,y),q=projectSurface(x+1,y);
  const len=Math.hypot(q.x-p.x,q.y-p.y);
  const d={x:(q.x-p.x)/len,y:(q.y-p.y)/len};
  const uphill=surfaceDirection(x,y,d.x,d.y),downhill=surfaceDirection(x,y,-d.x,-d.y);
  const up=projectSurface(x+uphill.x*.5,y+uphill.y*.5),down=projectSurface(x+downhill.x*.5,y+downhill.y*.5);
  assert.ok(Math.hypot(up.x-p.x,up.y-p.y)<Math.hypot(down.x-p.x,down.y-p.y));
});
test('upper and lower terraces contain usable ore for drills',()=>{
  const m=createMatch(),p=addPlayer(m,'driller');
  for(const [x,y,z] of [[1856,288,96],[384,1536,-72]]){
    assert.equal(terrainHeight(x+32,y+32),z);
    const ore=m.oreCells.find(c=>c.x===x+32&&c.y===y+32);
    assert.ok(ore&&ore.reserve>0);
    Object.assign(p,{x:x-16,y:y+32});p.stock.drill=1;
    assert.equal(applyCommand(m,p,{type:'build',kind:'drill',x,y,dir:0,portLane:0}).error,null);
  }
});

import {createTerrain,withTerrain} from './terrain.js';
import {withYaw} from './projection.js';
test('expanded surface preserves bounded slope and invertible picking at frontier sites across 64 seeds and four yaws',()=>{
 for(let seed=0;seed<64;seed++){
  const terrain=createTerrain(seed,{extended:false});assert.equal(terrain.width,5120);assert.equal(terrain.height,4480);
  const h=terrain.heights;for(let y=0;y<h.length;y++)for(let x=0;x<h[y].length;x++){
   if(x+1<h[y].length)assert.ok(Math.abs(h[y][x+1]-h[y][x])<=13+1e-8);
   if(y+1<h.length)assert.ok(Math.abs(h[y+1][x]-h[y][x])<=13+1e-8);
  }
  withTerrain(terrain,()=>{for(const yaw of [-30,60,150,240])withYaw(yaw,()=>{
   for(const p of [...terrain.frontier.sites,{x:2244,y:1200},{x:1200,y:1924},{x:3515,y:3195}]){
    const projected=projectSurface(p.x,p.y),q=unprojectSurface(projected.x,projected.y);
    assert.ok(Math.hypot(q.x-p.x,q.y-p.y)<.0001,`frontier picking ${seed}/${yaw}`);
   }
  });});
 }
});

test('expanded surface broad-phase collision is identical to original circle-rectangle checks',()=>withTerrain(createTerrain(54,{extended:false}),()=>{
 const props=createProps(),old=(x,y,r)=>x>=r&&y>=r&&x<=5120-r&&y<=4480-r&&!props.some(p=>{
  if(p.kind==='belt'||p.kind==='deposit')return false;
  const cx=Math.max(p.x,Math.min(x,p.x+p.w)),cy=Math.max(p.y,Math.min(y,p.y+p.h));return (x-cx)**2+(y-cy)**2<r**2;
 });
 for(let i=0;i<2000;i++){const x=(i*127.31)%5120,y=(i*317.17)%4480,r=[7,10,13,22][i%4];assert.equal(canStand(x,y,props,r),old(x,y,r));}
 for(const p of props.slice(0,30))for(const r of [7,10,13,22])for(const x of [p.x-r,p.x-r+.001,p.x+p.w+r,p.x+p.w+r-.001])assert.equal(canStand(x,p.y+p.h/2,props,r),old(x,p.y+p.h/2,r));
}));
