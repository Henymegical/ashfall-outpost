import test from 'node:test';
import assert from 'node:assert/strict';
import {terrainMaterialColor,terrainHorizonShade} from './terrain-visual.js';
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
import {createTerrain,withTerrain} from '../shared/simulation/terrain.js';
test('distant relief carries a readable height signal without discontinuities at a one-unit step',()=>{
 const terrain=createTerrain(10000);withTerrain(terrain,()=>{
  const samples=[],lum=(x,y)=>{const c=terrainMaterialColor(x,y);return .2126*(c>>16)+.7152*((c>>8)&255)+.0722*(c&255);};
  for(let y=21000;y<37000;y+=419)for(let x=41000;x<59000;x+=397){const h=terrainHeight(x,y);samples.push({x,y,h,l:lum(x,y)});}
  const hi=samples.filter(p=>p.h>42),lo=samples.filter(p=>p.h< -30),mean=a=>a.reduce((n,p)=>n+p.l,0)/a.length;
  assert.ok(hi.length>20&&lo.length>20);
  assert.ok(mean(hi)-mean(lo)>15,JSON.stringify({high:mean(hi),low:mean(lo)}));
  for(const p of samples.filter((_,i)=>i%13===0))assert.ok(Math.abs(lum(p.x+1,p.y)-p.l)<5);
 });
});

test('actual higher ground casts a bounded directional horizon shade while a flat or descending plane does not',()=>{
 const flat=()=>0,ridge=x=>Math.max(0,40-Math.abs(x+108)*.35);
 assert.equal(terrainHorizonShade(flat,0,0),0);
 assert.ok(terrainHorizonShade(ridge,0,0)>5);
 assert.equal(terrainHorizonShade(ridge,-108,0),0);
 assert.ok(terrainHorizonShade(x=>100-x,0,0)<=13);
});
