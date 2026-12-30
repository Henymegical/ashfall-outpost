import test from 'node:test';
import assert from 'node:assert/strict';
import {surveyCave,TILE} from './cave-layout.js';
import {sampleSite,makeExpedition,claimSample,finishSampleTrip,installSample,scannerBonus,restoreExpedition} from './expedition.js';

test('sample is on reachable walkable ground beyond the entry on multiple seeds',()=>{
 for(const seed of [8237,54,123,17,null]){
  const layout=surveyCave(1,seed),site=sampleSite(layout);
  assert.ok(site);assert.equal(layout.grid[Math.floor(site.y/TILE)][Math.floor(site.x/TILE)],'.');
  assert.ok(layout.open(site.x,site.y,25));assert.ok(Math.hypot(site.x-layout.exit.x,site.y-layout.exit.y)>=3*TILE);
  const start=[Math.floor(layout.exit.x/TILE),Math.floor(layout.exit.y/TILE)], queue=[start],seen=new Set([start.join(',')]);
  for(let i=0;i<queue.length;i++)for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
   const x=queue[i][0]+dx,y=queue[i][1]+dy,k=x+','+y;if(layout.grid[y]?.[x]&&layout.grid[y][x]!=='#'&&!seen.has(k)){seen.add(k);queue.push([x,y]);}
  }
  assert.ok(seen.has([Math.floor(site.x/TILE),Math.floor(site.y/TILE)].join(',')));
 }
});
test('sample claims are range checked, exclusive, delivered once and installed once',()=>{
 const s=makeExpedition(),site={x:100,y:100};
 const a={id:'a',zone:'cave',x:100,y:100},b={...a,id:'b'};
 assert.equal(claimSample(s,{...a,zone:'surface'},site),'out-of-range');
 assert.equal(claimSample(s,{...a,x:200},site),'out-of-range');
 assert.equal(claimSample(s,a,site),null);assert.equal(claimSample(s,b,site),'sample-unavailable');
 assert.equal(finishSampleTrip(s,'b',true),false);assert.equal(finishSampleTrip(s,'a',false),true);
 assert.equal(s.stage,'available');assert.equal(claimSample(s,b,site),null);
 assert.equal(finishSampleTrip(s,'b',true),true);assert.equal(finishSampleTrip(s,'b',true),false);
 assert.equal(installSample(s),true);assert.equal(installSample(s),false);assert.equal(scannerBonus(s),1.5);
 assert.equal(restoreExpedition(s).stage,'installed');
});
test('old saves and undelivered samples restore as available, delivered sample persists',()=>{
 assert.deepEqual(restoreExpedition(undefined),makeExpedition());
 assert.deepEqual(restoreExpedition({stage:'carried',carrier:'solo'}),makeExpedition());
 assert.deepEqual(restoreExpedition({stage:'delivered'}),{stage:'delivered',carrier:null});
});
