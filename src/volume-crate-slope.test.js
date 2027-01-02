import test from 'node:test';import assert from 'node:assert/strict';
import {createPlanetVolume,vlength,vnorm,vscale,vadd,vsub,vdot,excavateVolume} from '../shared/simulation/planet-volume.js';
import {unit} from '../shared/simulation/factory.js';
import {volumePlacementRadii,volumePlacementLevel,volumeFootprintLevel,volumeCrateFollowsTerrain,volumeUnitCenter,physicalVolumeGridGround,createVolumeCollisionIndex} from '../shared/simulation/volume-grid.js';
import {volumeGroundFootprint,volumeChartAxes} from './volume-chart-art.js';
const origin=()=>({...unit('crate',3200,2976),volumeGrid:true});
test('only an actual cargo crate accepts a moderate coherent incline, not a hole, twist or steep ledge',()=>{
 assert.equal(volumePlacementRadii('crate',[100,116,116,100,108],64,32),true);assert.equal(volumePlacementRadii('crate',[100,116,116,100,108],64,64),false);
 assert.equal(volumePlacementRadii('furnace',[100,116,116,100,108],64,64),false);assert.equal(volumePlacementRadii('crate',[100,100,116,116,108],64,32),false,'short side too steep');
 assert.equal(volumePlacementRadii('crate',[100,112,112,100,95],64,32),false,'centre unsupported');assert.equal(volumePlacementRadii('crate',[100,100,116,100,104],64,32),false,'warped diagonal');
});
test('the two real first-iron crate sites now have fitted feet and unchanged physical footprint, while old level crates remain radial',()=>{
 for(const seed of [512,2027,117167442,1313,7]){const world=createPlanetVolume(seed),p=origin(),point=volumeUnitCenter(world,p,{accurate:true}),sloped=[512,2027].includes(seed);assert.equal(volumeFootprintLevel(world,p),!sloped);assert.equal(volumePlacementLevel(world,p),true);assert.equal(volumeCrateFollowsTerrain(world,p),sloped);
  const axes=volumeChartAxes(world,p,point,{terrain:sloped,accurate:sloped});if(sloped){assert.ok(vdot(axes.up,vnorm(point))<.999);const corners=volumeGroundFootprint(world,p),predicted=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>vadd(point,vadd(vscale(axes.chartX,x*p.w/2),vscale(axes.chartY,y*p.h/2))));const max=Math.max(...corners.map((q,i)=>vlength(vsub(q,predicted[i]))));assert.ok(max<4.5,`real crate base fit ${seed} ${max}`);console.log('CRATE_REAL_SLOPE',JSON.stringify({seed,maxSupportError:max,tilt:Math.acos(vdot(axes.up,vnorm(point)))*180/Math.PI}));}else assert.ok(vlength(vsub(axes.up,vnorm(point)))<1e-10);
  const collision=createVolumeCollisionIndex(world,[p]);assert.equal(collision(point),true);const outside=physicalVolumeGridGround(world,p.x+p.w+20,p.y+p.h/2,{accurate:true});assert.equal(collision(outside),false);
  if(sloped){const cut=excavateVolume(world,point,26);assert.ok(cut.changed);assert.equal(volumePlacementLevel(world,p),false,'a real dug hole does not get a floating box');assert.equal(volumeCrateFollowsTerrain(world,p),false);}
 }
});
