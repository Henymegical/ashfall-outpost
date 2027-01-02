import test from 'node:test';
import assert from 'node:assert/strict';
import {createOrbitalWalker,stepOrbitalWalker,orbitalTerminalNear,orbitalStationActionAllowed,advanceOrbitalLanding} from './volume-orbital-station.js';
const travel=(p,x,y,n)=>{for(let i=0;i<n;i++)stepOrbitalWalker(p,x,y,50);};
test('station deck connects dock, cargo and navigation with physical walking, not a teleport',()=>{
 const p=createOrbitalWalker();assert.equal(orbitalTerminalNear(p),'dock');assert.ok(orbitalStationActionAllowed('arriving','dock','dock'));assert.ok(!orbitalStationActionAllowed('arriving','dock','arrive'));
 travel(p,1,0,22);travel(p,0,-1,3);travel(p,1,0,22);travel(p,0,-1,8);assert.equal(orbitalTerminalNear(p),'cargo');assert.ok(orbitalStationActionAllowed('docked','cargo','deposit'));assert.ok(!orbitalStationActionAllowed('arriving','cargo','deposit'));
 travel(p,0,1,10);travel(p,1,0,29);assert.equal(orbitalTerminalNear(p),'nav');assert.ok(orbitalStationActionAllowed('docked','nav','clear'));assert.ok(orbitalStationActionAllowed('cleared','nav','arrive'));assert.ok(!orbitalStationActionAllowed('docked','nav','arrive'));
});
test('walking never leaves the hull or steps through dock furniture',()=>{
 const p=createOrbitalWalker();travel(p,-1,0,100);assert.ok(p.x>=41&&p.x<46);travel(p,0,1,100);assert.ok(p.y<=169);travel(p,1,0,100);assert.ok(p.x<=133);assert.ok(!orbitalStationActionAllowed('cleared',null,'arrive'));
});
test('landing is a bounded visual descent after arrival, with no simulation or cargo effect',()=>{
 const landing={amount:1};const values=[];for(let i=0;i<48;i++)values.push(advanceOrbitalLanding(landing,50));assert.ok(values.every((v,i)=>!i||v<=values[i-1]));assert.ok(values[0]<1&&values[0]>.99);assert.ok(landing.amount<1e-10);for(let i=0;i<2;i++)advanceOrbitalLanding(landing,50);assert.equal(landing.amount,0);
});

import {orbitalWalkRoute,stepOrbitalRoute,ORBITAL_TERMINALS} from './volume-orbital-station.js';
test('click-to-walk reaches cargo and navigation along the same collision floor',()=>{
 const p=createOrbitalWalker();for(const id of ['cargo','engineering','nav','dock']){const t=ORBITAL_TERMINALS.find(x=>x.id===id),route=orbitalWalkRoute(p,t);assert.ok(route.length>0);for(let i=0;i<1000&&route.length;i++)stepOrbitalRoute(p,route,16);assert.equal(route.length,0);assert.equal(orbitalTerminalNear(p),id);}
});

test('engineering controls require the physical terminal and docked phase',()=>{assert.equal(orbitalStationActionAllowed('docked','engineering','upgrade-carrier'),true);assert.equal(orbitalStationActionAllowed('cleared','engineering','upgrade-carrier'),false);assert.equal(orbitalStationActionAllowed('docked','cargo','upgrade-warehouse'),false);});

test('medical installation is engineering-only, treatment is at an installed physical medical terminal',()=>{
 assert.equal(orbitalStationActionAllowed('docked','engineering','medical'),false);
 assert.equal(orbitalStationActionAllowed('docked','engineering','upgrade-medical'),true);
 assert.equal(orbitalStationActionAllowed('docked','medical','medical'),false);
 assert.equal(orbitalStationActionAllowed('docked','medical','medical',true,{medical:true}),true);
 for(const phase of ['arriving','cleared'])assert.equal(orbitalStationActionAllowed(phase,'medical','medical',true,{medical:true}),false);
 for(const terminal of ['cargo','nav','dock','engineering','warehouse','carrier',null])assert.equal(orbitalStationActionAllowed('docked',terminal,'medical',true,{medical:true}),false);
});

test('scientific archive transmission is available only at the physical navigation terminal while docked',()=>{
 assert.equal(orbitalStationActionAllowed('docked','nav','archive'),true);for(const terminal of ['cargo','engineering','dock',null])assert.equal(orbitalStationActionAllowed('docked',terminal,'archive'),false);for(const phase of ['arriving','cleared'])assert.equal(orbitalStationActionAllowed(phase,'nav','archive'),false);
});
test('undeployed capsule cannot use or walk into free station, and deployment opens the deck',()=>{
 const p=createOrbitalWalker(),cargo=ORBITAL_TERMINALS.find(x=>x.id==='cargo');
 assert.equal(orbitalStationActionAllowed('arriving','dock','deploy',false),true);
 assert.equal(orbitalStationActionAllowed('arriving','dock','dock',false),false);
 assert.equal(orbitalStationActionAllowed('docked','cargo','deposit',false),false);
 assert.deepEqual(orbitalWalkRoute(p,cargo,false),[]);
 for(let i=0;i<1000;i++)stepOrbitalWalker(p,1,0,16,false);
 assert.ok(p.x<=133);
 assert.ok(orbitalWalkRoute(p,cargo,true).length>0);
});

import {orbitalPointWalkable,orbitalDeckLayout} from './volume-orbital-station.js';
const extensionIds=['warehouse','carrier','medical'];
const controls={warehouse:'deposit',carrier:'withdraw',medical:'medical'};
function walkTo(p,id,modules={},built=true){
 const t=ORBITAL_TERMINALS.find(x=>x.id===id),route=orbitalWalkRoute(p,t,built,modules);
 assert.ok(route.length,'route to '+id);
 for(const q of route)assert.ok(orbitalPointWalkable(q.x,q.y,built,modules),'waypoint must be on deck');
 for(let i=0;i<1500&&route.length;i++){
  const old={...p};stepOrbitalRoute(p,route,16,built,modules);
  assert.ok(Math.hypot(p.x-old.x,p.y-old.y)<=82*.016+1e-8,'no teleport');
  assert.ok(orbitalPointWalkable(p.x,p.y,built,modules),'walker never intersects furniture or leaves hull');
 }
 assert.equal(route.length,0,'finished route to '+id);
 assert.equal(orbitalTerminalNear(p,built,modules),id);
 return {...p};
}
test('paid wings are absent from both collision and active terminals until purchased',()=>{
 const points={warehouse:{x:249,y:44},carrier:{x:79,y:82},medical:{x:350,y:216}};
 for(const id of extensionIds){
  const only={[id]:true},q=points[id];
  assert.equal(orbitalPointWalkable(q.x,q.y,true,{}),false);
  assert.equal(orbitalPointWalkable(q.x,q.y,true,only),true,id);
  assert.equal(orbitalPointWalkable(q.x,q.y,false,only),false);
  assert.equal(orbitalDeckLayout(true,{}).terminals.some(t=>t.id===id),false);
  assert.equal(orbitalDeckLayout(true,only).terminals.some(t=>t.id===id),true);
  assert.equal(orbitalTerminalNear(ORBITAL_TERMINALS.find(t=>t.id===id),true,{}),null);
  assert.equal(orbitalStationActionAllowed('docked',id,controls[id]),false);
  assert.equal(orbitalStationActionAllowed('docked',id,controls[id],false,only),false);
  assert.equal(orbitalStationActionAllowed('arriving',id,controls[id],true,only),false);
  assert.equal(orbitalStationActionAllowed('cleared',id,controls[id],true,only),false);
 }
});
test('all wings physically connect to the original deck and support their own terminal only',()=>{
 const p=createOrbitalWalker(),all={warehouse:true,carrier:true,medical:true};
 for(const id of [...extensionIds,'dock','cargo','nav','engineering',...extensionIds]){
  const q=walkTo(p,id,all);
  if(extensionIds.includes(id)){
   assert.equal(orbitalPointWalkable(q.x,q.y,true,{}),false,'terminal reached inside new floor '+id);
   assert.equal(orbitalStationActionAllowed('docked',id,controls[id],true,all),true);
   assert.equal(orbitalStationActionAllowed('docked',id,'upgrade-warehouse',true,all),false);
  }
 }
});
test('individually installed wing does not require the other wings; base routes stay reachable',()=>{
 for(const id of extensionIds){
  const p=createOrbitalWalker(),only={[id]:true};
  walkTo(p,id,only);
  for(const old of ['dock','cargo','engineering','nav'])walkTo(p,old,only);
  walkTo(p,id,only);
 }
});
test('warehouse and carrier use the same cargo-transfer actions but medical is distinct',()=>{
 const modules={warehouse:true,carrier:true,medical:true};
 for(const id of ['cargo','warehouse','carrier'])for(const action of ['deposit','withdraw'])assert.equal(orbitalStationActionAllowed('docked',id,action,true,modules),true);
 assert.equal(orbitalStationActionAllowed('docked','medical','deposit',true,modules),false);
 assert.equal(orbitalStationActionAllowed('docked','medical','withdraw',true,modules),false);
});
