import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {createTerrain,withTerrain} from '../shared/simulation/terrain.js';
import {createProps,canStand,WIDTH,HEIGHT} from '../shared/simulation/world.js';
// CPU-only deterministic comparison against the original exact circle test.
// This is an operation benchmark, not an FPS or GPU performance claim.
const count=Number(process.env.COLLISION_QUERIES??50000);
withTerrain(createTerrain(8237),()=>{
 const props=createProps(),queries=Array.from({length:count},(_,i)=>[(i*127.31)%WIDTH,(i*317.17)%HEIGHT,[7,10,13,22][i%4]]);
 const original=(x,y,r)=>x>=r&&y>=r&&x<=WIDTH-r&&y<=HEIGHT-r&&!props.some(p=>{
  if(p.kind==='deposit'||p.kind==='belt')return false;
  const cx=Math.max(p.x,Math.min(x,p.x+p.w)),cy=Math.max(p.y,Math.min(y,p.y+p.h));return (x-cx)**2+(y-cy)**2<r*r;
 });
 const current=(x,y,r)=>canStand(x,y,props,r),run=fn=>{const t=performance.now(),results=queries.map(q=>fn(...q));return {ms:performance.now()-t,results};},rows=[];
 for(let trial=0;trial<3;trial++){
  const pair=trial%2?[run(current),run(original)]:[run(original),run(current)].reverse();assert.deepEqual(pair[0].results,pair[1].results);
  rows.push({oldMs:Math.round(pair[1].ms),newMs:Math.round(pair[0].ms),factor:pair[1].ms/pair[0].ms});
 }
 console.log(JSON.stringify({seed:8237,props:props.length,queries:count,identical:true,rows},null,2));
});
