import {test} from 'node:test';import assert from 'node:assert/strict';
import {connectedSectionAir} from './volume-section-connectivity.js';
test('cutaway opens only air connected to the player, including a lower corridor routed around rock',()=>{
 const air=new Set(['2,2,1','2,2,2','2,1,1','1,1,1','1,1,2','0,0,2','4,4,0','4,4,1','4,4,2','3,3,2']);
 const mask=connectedSectionAir(5,3,[2,2,1],(x,y,z)=>air.has(`${x},${y},${z}`)?-1:1);
 assert.equal(mask.count,5);assert.equal(mask.top[2+2*5],1);assert.equal(mask.top[1+1*5],1);assert.equal(mask.top[4+4*5],0);assert.equal(mask.top[3+3*5],0);assert.equal(mask.top[0],0);
});
test('seed search stays adjacent; a sealed arbitrary air component is not selected',()=>{
 assert.equal(connectedSectionAir(5,3,[2,2,1],(x,y,z)=>x===0&&y===0?-1:1),null);
});
import {sectionApertureVisible} from './volume-section-connectivity.js';
test('cutaway objects are hidden by the same oblique section cap rather than floating over sealed rock',()=>{
 const mask=new Uint8Array(25);mask[12]=mask[13]=mask[17]=mask[18]=1;
 const section={base:100,slope:[0,0,0],side:5,step:10,n:2,radial:[0,0,1],right:[1,0,0],forward:[0,1,0],mask};
 assert.equal(sectionApertureVisible(section,[0,0,150],[0,0,90]),true);assert.equal(sectionApertureVisible(section,[0,0,150],[-18,-18,85]),false);
 assert.equal(sectionApertureVisible(section,[18,0,150],[-2,0,90]),true);assert.equal(sectionApertureVisible(section,[0,0,150],[0,0,110]),true);
 assert.equal(sectionApertureVisible(section,[0,0,150],[0,0,110],true),true);assert.equal(sectionApertureVisible(section,[0,0,150],[-18,-18,110],true),false);
});
