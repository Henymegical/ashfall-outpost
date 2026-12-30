import {test} from 'node:test';import assert from 'node:assert/strict';
import {createTerrain,withTerrain} from './terrain.js';import {createProps,canStand} from './world.js';import {fieldFinds} from './frontier-find.js';import {surfaceHazardSites,surfaceHazardState,surfaceHazardProfile,surfaceHazardHit} from './surface-hazards.js';
test('new native hazards occupy distant accessible regions, do not overwrite field finds, and are deterministic',()=>{
 for(const seed of [54,8237,...Array.from({length:64},(_,i)=>i)])withTerrain(createTerrain(seed),()=>{
  const world=createTerrain(seed),props=createProps(),finds=fieldFinds(world,props),sites=surfaceHazardSites(world,props,finds);
  assert.deepEqual(sites,surfaceHazardSites(world,props,finds));assert.ok(sites.length>=7,`${seed}: ${sites.length}`);
  for(const s of sites){assert.ok(s.x>3520||s.y>3200);assert.ok(canStand(s.x,s.y,props,25));assert.ok(finds.every(f=>Math.hypot(s.x-f.x,s.y-f.y)>surfaceHazardProfile(s).radius+34));}
 });
});
test('a surface eruption telegraphs, damages at most once per cycle, and ignores players in caves',()=>{
 const h={id:'h',kind:'discharge',x:1120,y:1010,offset:0},p={x:1120,y:1010,zone:'surface'},hits=new Map(),profile=surfaceHazardProfile(h);
 assert.equal(surfaceHazardState(h,0).phase,'calm');assert.equal(surfaceHazardState(h,profile.period-profile.burst-100).phase,'warning');
 assert.equal(surfaceHazardHit([h],p,profile.period-profile.burst-100,hits),null);assert.equal(surfaceHazardHit([h],p,profile.period-profile.burst,hits).damage,profile.damage);
 assert.equal(surfaceHazardHit([h],p,profile.period-profile.burst+100,hits),null);assert.ok(surfaceHazardHit([h],p,2*profile.period-profile.burst,hits));assert.equal(surfaceHazardHit([h],{...p,zone:'cave'},3*profile.period-profile.burst,hits),null);
});
