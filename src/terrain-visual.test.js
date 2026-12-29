import test from 'node:test';
import assert from 'node:assert/strict';
import {terrainMaterialColor} from './terrain-visual.js';
import {terrainHeight} from '../shared/simulation/terrain.js';
test('terrain palette has no discontinuous color change near zero elevation',()=>{
  let found=0;
  const color=(x,y)=>{const c=terrainMaterialColor(x,y);return [c>>16,(c>>8)&255,c&255];};
  for(let y=640;y<900;y+=3)for(let x=650;x<960;x+=1){
    const a=terrainHeight(x,y),b=terrainHeight(x+1,y);
    if((a<0)===(b<0))continue;
    found++;
    const p=color(x,y),q=color(x+1,y);
    assert.ok(Math.max(...p.map((v,i)=>Math.abs(v-q[i])))<=3);
  }
  assert.ok(found>10);
});

test('the shallow cave depression remains visibly darker than its level surroundings',()=>{
  const lum=(x,y)=>{const c=terrainMaterialColor(x,y);return .2126*(c>>16)+.7152*((c>>8)&255)+.0722*(c&255);};
  assert.ok(terrainHeight(800,736)<-30);
  assert.ok(Math.abs(terrainHeight(800,928))<.1);
  assert.ok(lum(800,928)-lum(800,736)>7);
});
