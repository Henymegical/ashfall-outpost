// Isolated CPU profile, not a graphics FPS benchmark.
import {performance} from 'node:perf_hooks';
import {createMatch,stepMatch} from '../shared/simulation/match.js';
import {reconcileVolumeSurface} from '../shared/simulation/volume-match.js';
import {unit,supply} from '../shared/simulation/factory.js';
import {propId} from '../shared/simulation/world.js';
import {VOLUME_GRID_SPAWN} from '../shared/simulation/volume-grid.js';
import {RoomState,syncRoomState} from '../server/room-schema.js';
import {Encoder} from '@colyseus/schema';
const m=createMatch(0,7,{volume:true}),{x,y}=VOLUME_GRID_SPAWN,belts=[];
for(let i=0;i<1024;i++){const row=Math.floor(i/32),col=i%32,p={...unit('belt',x+256+(row%2?31-col:col)*32,y+256+row*32,col===31&&i<1023?1:row%2?2:0),volumeGrid:true};if(i%8===7)p.ore=1;belts.push(p);}
m.units.push(...belts);m.unitsById=new Map(m.units.map(p=>[p.id??propId(p),p]));m.powerOverride=true;supply(m.units,true);reconcileVolumeSurface(m,true);
Encoder.BUFFER_SIZE=Math.max(Encoder.BUFFER_SIZE,256*1024);
const state=new RoomState();syncRoomState(state,m);const enc=new Encoder(state);enc.encodeAll();enc.discardChanges();
const runs=[];for(let i=0;i<150;i++){const a=performance.now();stepMatch(m);const b=performance.now();syncRoomState(state,m);const c=performance.now();enc.encode();enc.discardChanges();const d=performance.now();if(i>=25)runs.push([b-a,c-b,d-c]);}
const stats=i=>{const a=runs.map(r=>r[i]).sort((a,b)=>a-b);return {median:a[Math.floor(a.length*.5)],p95:a[Math.floor(a.length*.95)],mean:a.reduce((x,y)=>x+y,0)/a.length};};
console.log(JSON.stringify({units:m.units.length,steps:runs.length,step:stats(0),schema:stats(1),encode:stats(2)}));
