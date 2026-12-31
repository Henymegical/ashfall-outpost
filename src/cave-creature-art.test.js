import test from 'node:test';
import assert from 'node:assert/strict';
import {drawSpecialCaveCreature} from './cave-creature-art.js';
import {PixelBrush} from './pixel-brush.js';
import {project,withYaw} from './projection.js';
import {cavePulseBoundary,drawCavePulse,crusherChargeSegments,drawCaveAttack,addCaveCreatureDeath,drawCaveCreatureDeaths} from './cave-effects.js';
import {surveyCave} from '../shared/simulation/cave-layout.js';
import {caveCreatureSpawns} from '../shared/simulation/cave-creatures.js';
import {caveLairMarks} from './cave-lair.js';

const species=['spitter','skitter','bell','spindle','warden','crusher','burrower','prism','lamellid'];
test('nine original silhouettes paint finite, distinct masks in every camera angle, attack and impact',()=>{
  const hashes=new Set();
  for(const yaw of [-30,60,150,240])withYaw(yaw,()=>{
    for(const kind of species){
      const pixels=new Map();let color;
      const target={fillStyle(c,a){assert.ok(Number.isFinite(c)&&a>=0&&a<=1);color=c;},fillRect(x,y,w,h){
        assert.ok([x,y,w,h].every(Number.isFinite));assert.ok(w>0&&h>0);
        assert.ok(Math.abs(x)<100&&Math.abs(y)<100);
        for(let j=0;j<h/1.6-.01;j++)for(let i=0;i<w/1.6-.01;i++)pixels.set(`${Math.round(x/1.6)+i},${Math.round(y/1.6)+j}`,color);
      }};
      const brush=new PixelBrush(target),pose={species:kind,time:1200,direction:project(1,0),gait:.65,walkPhase:1.9,attack:.9,brace:.6,dash:.25,impact:.35,fury:['warden','crusher','prism'].includes(kind),exposed:['crusher','prism'].includes(kind)?.8:0};
      assert.equal(drawSpecialCaveCreature(brush,true,pose),true);assert.ok(pixels.size>90);
      const hash=JSON.stringify([...pixels].sort());assert.ok(!hashes.has(hash));hashes.add(hash);
    }
  });
  assert.equal(drawSpecialCaveCreature({},false,{species:'runner'}),false);
});
test('pulse warning boundary is clipped in world coordinates and draw remains finite for every orbit',()=>{
  const enemy={x:0,y:0,species:'warden',hp:14,maxHp:14,pulseAt:1420,pulseDuration:1320,pulseRadius:112};
  const layout={open:(x)=>x<42,relief:{project:(x,y,z=0)=>{const p=project(x,y);p.y-=5*Math.sin(x/12)+z;return p;}}};
  const boundary=cavePulseBoundary(layout,enemy);assert.equal(boundary.length,32);assert.ok(boundary.every(p=>p.x<42&&p.reach<=112));
  assert.equal(boundary[0].reach,40);assert.equal(boundary[16].reach,112);
  for(const yaw of [-30,60,150,240])withYaw(yaw,()=>{
    const calls=[];const g=new Proxy({}, {get(_target,name){return (...args)=>{if(name==='lineBetween')calls.push(args);return g;};}});
    drawCavePulse(g,layout,enemy,1000);assert.ok(calls.length>8&&calls.flat().every(Number.isFinite));
    calls.length=0;drawCavePulse(g,layout,{...enemy,pulseAt:0,pulseFlashAt:1760},1550);assert.ok(calls.length>8);
  });
});
test('lair fragments are deterministic and never bridge wall, crystal or vent cells',()=>{
 for(const seed of [54,8237,123,17]){
  const layout=surveyCave(1,seed),site=caveCreatureSpawns(layout).find(s=>s.species==='warden'),marks=caveLairMarks(layout,site);
  assert.deepEqual(marks,caveLairMarks(layout,site));assert.ok(marks.length>=5);
  assert.ok(marks.every(mark=>mark.points.every(p=>layout.open(p.x,p.y,5)&&layout.grid[Math.floor(p.y/64)][Math.floor(p.x/64)]==='.' )));
 }
});

test('terrain-clipped warning geometry is reused across frames and refreshed only when the cast point changes',()=>{
 let queries=0;const layout={open:()=>{queries++;return true;}},e={id:6,x:10,y:15,species:'warden',pulseRadius:112};
 const first=cavePulseBoundary(layout,e),count=queries;assert.ok(count>0);
 assert.equal(cavePulseBoundary(layout,{...e,pulseAt:900}),first);assert.equal(queries,count);
 const second=cavePulseBoundary(layout,{...e,pulseX:16,pulseY:15});assert.notEqual(first,second);assert.ok(queries>count);
});

test('death cue list is bounded, deterministic and clears itself after the final fragment',()=>{
 const s={};for(let id=0;id<30;id++)addCaveCreatureDeath(s,{id,x:0,y:0,species:id===29?'warden':'spitter'},100);
 assert.equal(s.caveDeaths.length,12);assert.equal(s.caveDeaths[0].id,18);
 let calls=0;const g=new Proxy({}, {get(_target,name){return (...args)=>{if(name==='fillRect')calls++;return g;};}});
 drawCaveCreatureDeaths(g,s,{open:()=>true},300);assert.ok(calls>0&&calls<180);
 drawCaveCreatureDeaths(g,s,{open:()=>true},900);assert.equal(s.caveDeaths.length,0);
});


test('Crusher warning tracks its exact locked capsule, clips walls and projects all four camera angles',()=>{
 const e={id:8,species:'crusher',x:0,y:0,charge:1180,headingX:1,headingY:0,chargeLength:72,chargeOriginX:0,chargeOriginY:0};
 const floor={open:(x)=>x<100,relief:{project:(x,y,z=0)=>{const p=project(x,y);p.y-=5*Math.sin(x/12)+z;return p;}}};
 const lines=crusherChargeSegments(floor,e);assert.ok(lines.length>18);assert.ok(lines.flat().every(p=>p.x<100&&p.x>=-34&&Math.abs(p.y)<=34));
 for(const yaw of [-30,60,150,240])withYaw(yaw,()=>{const calls=[];const g=new Proxy({}, {get(_target,name){return (...args)=>{if(name==='lineBetween')calls.push(args);return g;};}});drawCaveAttack(g,floor,e,950,'charge');assert.ok(calls.length>20&&calls.flat().every(Number.isFinite));});
});
