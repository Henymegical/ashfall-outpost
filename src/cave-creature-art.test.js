import test from 'node:test';
import assert from 'node:assert/strict';
import {drawSpecialCaveCreature} from './cave-creature-art.js';
import {PixelBrush} from './pixel-brush.js';
import {project,withYaw} from './projection.js';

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
