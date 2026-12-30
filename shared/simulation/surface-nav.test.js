import {test} from 'node:test';
import assert from 'node:assert/strict';
import {surfaceDetour} from './surface-nav.js';
import {canStand} from './world.js';
import {stepSurfaceEnemy} from './surface-ecology.js';
import {unit} from './factory.js';
test('bounded raid detour routes around a wide obstacle without teleporting',()=>{
 const wall={kind:'rock',x:500,y:330,w:112,h:150};const target={x:700,y:400},origin={x:420,y:400};
 const path=surfaceDetour(origin,target,[wall],8,25);assert.ok(path?.length);assert.ok(path.some(p=>p.y<322||p.y>488));
 let prev=origin;for(const p of path){for(let i=1;i<=8;i++)assert.ok(canStand(prev.x+(p.x-prev.x)*i/8,prev.y+(p.y-prev.y)*i/8,[wall],8));prev=p;}
 assert.ok(Math.hypot(prev.x-target.x,prev.y-target.y)<40);
});
test('raid steering eventually gets around a blocking outcrop and attacks the target',()=>{
 const wall={kind:'rock',x:500,y:330,w:112,h:150};const base=unit('relay',700,336);const e={id:'raid',kind:'raider',raid:true,x:420,y:400,homeX:420,homeY:400,health:3,attackAt:0,dx:1,dy:0,aimX:1,aimY:0};
 let attacked=false;for(let t=0;t<20000;t+=50){const s=stepSurfaceEnemy(e,null,[base],[wall,base],t,50);if(s.attack?.building===base){attacked=true;break;}}
 assert.ok(attacked,JSON.stringify(e));
});
