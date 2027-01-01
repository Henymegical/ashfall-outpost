import {test} from 'node:test';
import assert from 'node:assert/strict';
import {volumeOutputGeometry,projectVolumeOutput,volumeOutputRaster} from './volume-output-visual.js';
import {unit,outputCell,rotateOutput} from '../shared/simulation/factory.js';
import {createPlanetVolume} from '../shared/simulation/planet-volume.js';
import {canonicalVolumeCell,VOLUME_GRID_SIZE,volumeUnitCenter} from '../shared/simulation/volume-grid.js';
import {makePlanetCamera,planetTangentBasis} from '../shared/simulation/planet-camera.js';
test('the actual outlet chevron lies inside its real receiving cell for each face/lane, including a chart seam',()=>{
 const w=createPlanetVolume(7);for(const [x,y,dir] of [[3200,3008,0],[3200,3008,1],[3200,3008,2],[3200,3008,3],[VOLUME_GRID_SIZE-64,3008,0],[0,3008,2]]){
  const p={...unit('furnace',x,y,dir,0),volumeGrid:true};
  for(let i=0;i<2;i++){const expected=outputCell(p),geo=volumeOutputGeometry(w,p),tip=canonicalVolumeCell(geo.tip);assert.deepEqual([geo.cell.x,geo.cell.y],[expected.x,expected.y]);assert.deepEqual([tip.x,tip.y],[expected.x,expected.y]);assert.equal(geo.dir,dir);assert.equal(geo.lane,i);assert.equal(geo.chevron.length,6);for(const q of geo.chevron){const c=canonicalVolumeCell(q);assert.deepEqual([c.x,c.y],[expected.x,expected.y]);}
   const point=volumeUnitCenter(w,p,{accurate:true});for(const pitch of [.12,.52,.78,1.48])for(const yaw of [0,Math.PI/2,Math.PI,3*Math.PI/2]){const cam=makePlanetCamera(point,planetTangentBasis(point),{yaw,pitch,distance:580,perspective:.16}),projected=projectVolumeOutput(cam,geo);assert.ok(projected?.points.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)));assert.equal(projected.chevron.length,6);const area=Math.abs(projected.chevron.reduce((n,a,i)=>{const b=projected.chevron[(i+1)%6];return n+a.x*b.y-a.y*b.x;},0))/2;assert.ok(area>1);assert.ok(Math.hypot(projected.destination.x-projected.tip.x,projected.destination.y-projected.tip.y)<18);}
   rotateOutput(p);
  }
  assert.equal(p.dir,dir);assert.equal(p.portLane,0);
 }
});


test('outlet pixel raster reuses a translated or proportionally zoomed pose but invalidates direction, power and fog',()=>{
 const base={tip:{x:320,y:220,scale:1.2},chevron:[{x:316,y:219},{x:318,y:214},{x:320,y:220},{x:322,y:214},{x:324,y:219}]};
 const shifted={tip:{x:base.tip.x+100,y:base.tip.y-80,scale:base.tip.scale*1.6},chevron:base.chevron.map(q=>({x:420+(q.x-320)*1.6,y:140+(q.y-220)*1.6}))};
 const a=volumeOutputRaster(base,true,.1),b=volumeOutputRaster(shifted,true,.1);assert.equal(a.key,b.key);assert.ok(Math.abs(a.step*1.6-b.step)<1e-8);
 assert.notEqual(a.key,volumeOutputRaster(base,false,.1).key);assert.notEqual(a.key,volumeOutputRaster(base,true,.4).key);
 const turn={...base,chevron:base.chevron.map(q=>({x:base.tip.x+(q.y-base.tip.y),y:base.tip.y-(q.x-base.tip.x)}))};assert.notEqual(a.key,volumeOutputRaster(turn,true,.1).key);
});
