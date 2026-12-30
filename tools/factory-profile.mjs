import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import * as current from '../shared/simulation/factory.js';
// Compare the previous committed implementation, not a second approximate model.
// This measures simulation work only (not GPU or network frame time).
const baselineRef=process.argv[2]??'edc5a6c';
const source=execFileSync('git',['show',`${baselineRef}:shared/simulation/factory.js`],{encoding:'utf8'}).replace(/from '\.\/(.*?)'/g,(_,name)=>`from '${pathToFileURL(resolve('shared/simulation',name))}'`);
const baseline=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const ticks=Number(process.env.FACTORY_PROFILE_TICKS??6000),lines=48;
function make(factory){
 const units=[],ore=[];for(let i=0;i<lines;i++){
  const x=64+(i%6)*448,y=64+Math.floor(i/6)*128;
  const drill=factory.unit('drill',x,y,0),b1=factory.unit('belt',x+64,y,0),b2=factory.unit('belt',x+96,y,0),f=factory.unit('furnace',x+128,y,0),c=factory.unit('crate',x+192,y,0);
  units.push(drill,b1,b2,f,c);
  for(const [dx,dy] of [[0,0],[32,0],[0,32],[32,32]])ore.push({x:x+dx,y:y+dy,w:32,h:32,kind:'deposit',reserve:48});
 }
 factory.supply(units,true);return {units,ore};
}
function run(factory){
 const {units,ore}=make(factory),start=performance.now();
 for(let t=0;t<ticks;t++){
  if(t===Math.floor(ticks/3))factory.rotateOutput(units[1]);
  if(t===Math.floor(ticks/3)+100)factory.rotateOutput(units[1]);
  if(t===Math.floor(ticks*2/3)){units[3].x+=32;units[3].x-=32;units[4]=factory.unit('crate',units[4].x,units[4].y,0);factory.supply(units,true);}
  factory.tick(units,50,ore);
 }
 const ms=performance.now()-start;return {ms,state:JSON.stringify({units,ore})};
}
const rows=[];for(let trial=0;trial<3;trial++){
 const pair=trial%2?[run(current),run(baseline)]:[run(baseline),run(current)].reverse();
 assert.equal(pair[0].state,pair[1].state,'factory output diverged');rows.push({baselineMs:Math.round(pair[1].ms),cachedMs:Math.round(pair[0].ms),ratio:pair[1].ms/pair[0].ms});
}
console.log(JSON.stringify({units:lines*5,ticks,identical:true,rows},null,2));
