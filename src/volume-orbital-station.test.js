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

test('medical service and installation are physical engineering-terminal actions only',()=>{
 assert.equal(orbitalStationActionAllowed('docked','engineering','medical'),true);assert.equal(orbitalStationActionAllowed('docked','engineering','upgrade-medical'),true);
 for(const phase of ['arriving','cleared'])assert.equal(orbitalStationActionAllowed(phase,'engineering','medical'),false);
 for(const terminal of ['cargo','nav','dock',null])assert.equal(orbitalStationActionAllowed('docked',terminal,'medical'),false);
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
