import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerPropIndex,invalidatePropIndex,filterPropsNear,somePropNear} from './prop-index.js';
import {createTerrain,withTerrain} from './terrain.js';
import {createProps,canStand} from './world.js';
import {createMatch,addPlayer,applyCommand} from './match.js';
import {unit} from './factory.js';
test('registered continent exactly matches linear collision across seeds, boundaries, and tangent cases',()=>{
 for(const seed of [54,8237,10000]){
  withTerrain(createTerrain(seed),()=>{
   const p=createProps(),linear=p.slice();registerPropIndex(p);
   for(let i=0;i<10000;i++){const x=i*127.31%16384,y=i*317.17%16384,r=[7,10,13,22][i%4];assert.equal(canStand(x,y,p,r),canStand(x,y,linear,r));}
   for(const a of p.slice(0,200))for(const r of [7,10,22])for(const x of [a.x-r,a.x-r+.001,a.x+a.w+r,a.x+a.w+r-.001])assert.equal(canStand(x,a.y+a.h/2,p,r),canStand(x,a.y+a.h/2,linear,r));
  });
 }
});
test('index rebuilds on add/remove and explicit same-length mutation; local filtered query preserves exact identity and order',()=>{
 const a={x:180,y:180,w:40,h:40,kind:'rock'},b={x:120,y:200,w:500,h:16,kind:'relay'},c={x:1000,y:1000,w:32,h:32,kind:'tree'};
 const props=[a,b,a,c];registerPropIndex(props);
 const pred=p=>p.x+p.w>=185&&p.x<=210&&p.y+p.h>=185&&p.y<=210;
 assert.deepEqual(filterPropsNear(props,185,185,210,210,pred),props.filter(pred));
 assert.equal(somePropNear(props,185,185,210,210,pred),true);
 props.splice(0,3);assert.equal(canStand(200,200,props),true);
 props.push(b);assert.equal(canStand(200,205,props),false);
 b.x=4000;b.y=4000;invalidatePropIndex(props);assert.equal(canStand(200,205,props),true);
 props[0]={x:200,y:200,w:32,h:32,kind:'relay'};invalidatePropIndex(props);assert.equal(canStand(201,205,props),false);
});
test('authoritative construction and dismantling update the registered world geometry',()=>{
 const m=createMatch(0,10000),p=addPlayer(m,'a');m.powerOverride=true;
 // Clear unused overlapping fixture position, retain actual authoritative placement.
 let cell;
 withTerrain(m.terrain,()=>{for(let y=928;y<=1056&&!cell;y+=32)for(let x=960;x<=1248&&!cell;x+=32){
  const u=unit('lamp',x,y),pos={x:x-22,y:y+16};if(!canStand(pos.x,pos.y,m.props))continue;
  Object.assign(p,pos);
  const c={type:'build',kind:'lamp',x,y,dir:0,portLane:0,id:1};
  if(applyCommand(m,p,c).error===null)cell={x,y};
 }});
 assert.ok(cell);
 const target=[...m.unitsById.entries()].find(([,u])=>u.kind==='lamp'&&u.x===cell.x&&u.y===cell.y);
 assert.ok(target);const [id,u]=target;withTerrain(m.terrain,()=>assert.equal(canStand(u.x+16,u.y+16,m.props),false));
 assert.equal(applyCommand(m,p,{type:'demolish',id:2,unitId:id}).error,null);withTerrain(m.terrain,()=>assert.equal(canStand(u.x+16,u.y+16,m.props),true));
});
