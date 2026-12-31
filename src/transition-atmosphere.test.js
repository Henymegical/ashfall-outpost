import test from 'node:test';
import assert from 'node:assert/strict';
import {transitionAtmosphere} from './transition-atmosphere.js';
import {surveyPassage} from '../shared/simulation/passage.js';
import {caveStratum} from '../shared/simulation/cave-sector.js';
test('each physical seam shares the same fog and background and intervening colors change continuously',()=>{
 for(let n=1;n<=24;n++){
  const p=surveyPassage(7,n),a=transitionAtmosphere(p,{y:p.upper.y-12}),b=transitionAtmosphere(p,{y:p.lower.y+12});
  const old=transitionAtmosphere(n===1?null:{sector:n-1}),next=transitionAtmosphere({sector:n});
  assert.equal(a.background,old.background);assert.equal(a.fog,old.fog);assert.equal(b.background,next.background);assert.equal(b.fog,next.fog);
  let prev=a;for(let i=1;i<=128;i++){const t=i/128,v=transitionAtmosphere(p,{y:(p.upper.y-12)*(1-t)+(p.lower.y+12)*t});assert.ok(v.depth>=prev.depth);for(const shift of [16,8,0])assert.ok(Math.abs((v.fog>>shift&255)-(prev.fog>>shift&255))<=2);prev=v;}
  assert.equal(next.background,caveStratum(n).background);
 }
});
