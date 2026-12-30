import assert from 'node:assert/strict';
import {createTerrain,withTerrain} from '../shared/simulation/terrain.js';
import {createProps,canStand} from '../shared/simulation/world.js';
import {registerPropIndex,filterPropsNear} from '../shared/simulation/prop-index.js';
const seed=Number(process.argv[2]??10000),n=50000;
withTerrain(createTerrain(seed),()=>{
 const props=createProps(),linear=props.slice();
 const samples=Array.from({length:n},(_,i)=>({x:i*127.31%16384,y:i*317.17%16384,r:[7,10,13,22][i%4]}));
 const around=props.filter(p=>p.kind!=='deposit').slice(0,200).flatMap(p=>Array.from({length:10},(_,i)=>({x:p.x+p.w/2+(i-5)*7.1,y:p.y+p.h/2+i*3.7,r:10})));
 samples.push(...around);
 const t=performance.now();registerPropIndex(props);const buildMs=performance.now()-t;
 const run=(source)=>samples.map(({x,y,r})=>canStand(x,y,source,r));
 const expected=run(linear);assert.deepEqual(run(props),expected);
 const trials=[];
 for(let i=0;i<5;i++){
  const from=performance.now();assert.deepEqual(run(linear),expected);const linearMs=performance.now()-from;
  const start=performance.now();assert.deepEqual(run(props),expected);const indexedMs=performance.now()-start;
  trials.push({linearMs,indexedMs,speedup:linearMs/indexedMs});
 }
 const nearby=[];for(const p of samples.slice(0,2000)){
  const r=80,pred=q=>q.x+q.w>=p.x-r&&q.x<=p.x+r&&q.y+q.h>=p.y-r&&q.y<=p.y+r;
  assert.deepEqual(filterPropsNear(props,p.x-r,p.y-r,p.x+r,p.y+r,pred),linear.filter(pred));
 }
 console.log(JSON.stringify({seed,props:props.length,queries:samples.length,buildMs,trials,exact:true},null,2));
});
