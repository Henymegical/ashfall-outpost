// Reproducible simulation-only comparison: four actual players plus 1024
// physical belts. Run in exact checkouts, not alongside browser stress.
import {performance} from 'node:perf_hooks';
import {createMatch,addPlayer,applyCommand,stepMatch} from '../shared/simulation/match.js';
import {reconcileVolumeSurface} from '../shared/simulation/volume-match.js';
import {VOLUME_GRID_SPAWN} from '../shared/simulation/volume-grid.js';
import {unit,supply} from '../shared/simulation/factory.js';
import {propId} from '../shared/simulation/world.js';
const m=createMatch(0,7,{volume:true}),{x,y}=VOLUME_GRID_SPAWN,players=Array.from({length:4},(_,i)=>addPlayer(m,'peer'+i));
for(let i=0;i<1024;i++){const row=Math.floor(i/32),col=i%32,p={...unit('belt',x+256+(row%2?31-col:col)*32,y+256+row*32,col===31&&i<1023?1:row%2?2:0),volumeGrid:true};if(i%8===7)p.ore=1;m.units.push(p);}
m.units.push({...unit('machine',x+96,y-128),volumeGrid:true});m.unitsById=new Map(m.units.map(p=>[p.id??propId(p),p]));m.powerOverride=true;supply(m.units,true);reconcileVolumeSurface(m,true);
const dirs=[[1,0],[0,1],[-1,0],[0,-1]],times=[];let maxNative=0,steps=300;
for(let n=0;n<steps;n++){const a=performance.now();for(let i=0;i<players.length;i++){const dir=dirs[(Math.floor(n/12)+i)%4];applyCommand(m,players[i],{type:'volume-move',seq:n+1,x:dir[0],y:dir[1],yaw:0});}stepMatch(m);const b=performance.now();maxNative=Math.max(maxNative,m.volumeCombat.enemies.size);if(n>=30)times.push(b-a);}
const sorted=[...times].sort((a,b)=>a-b),avg=times.reduce((n,x)=>n+x,0)/times.length;console.log(JSON.stringify({units:m.units.length,players:players.length,steps:times.length,maxNative,median:sorted[Math.floor(sorted.length*.5)],p95:sorted[Math.floor(sorted.length*.95)],mean:avg,max:sorted.at(-1),simulationMs:m.time}));
