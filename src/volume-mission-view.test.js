import test from 'node:test';
import assert from 'node:assert/strict';
import {createVolumeMissionView,beginVolumeMissionView,advanceVolumeMissionView,resetVolumeMissionView} from './volume-mission-view.js';
import {makePlanetCamera,planetTangentBasis,projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {vadd,vscale} from '../shared/simulation/planet-volume.js';

test('mission framing starts only on an explicit local request; waits for actual departure and restores on completion',()=>{
 const view=createVolumeMissionView(),focus=[0,0,3072],point=[50,150,3068],u={id:'yard',kind:'missionyard',hp:100,process:'departing',missionStage:4,elapsed:5000};
 const tick=(extra={})=>advanceVolumeMissionView(view,{focus,point,unit:u,dt:50,...extra});
 assert.deepEqual(tick(),{focus,zoom:1});
 assert.ok(beginVolumeMissionView(view,u.id));
 assert.deepEqual(tick({unit:{...u,process:'qualified'}}),{focus,zoom:1});
 for(let i=0;i<30;i++)tick();
 const pose=tick();assert.ok(pose.zoom<.82&&pose.zoom>.74&&pose.focus[2]>focus[2]);
 tick({unit:{...u,process:'departed'}});
 for(let i=0;i<100;i++)tick();
 assert.deepEqual(tick(),{focus,zoom:1});assert.equal(view.unitId,null);
});
test('manual control, distant pad and camera lock never force focus or modify the original setting',()=>{
 const view=createVolumeMissionView(),focus=[0,0,3072],point=[50,150,3068],unit={id:'yard',kind:'missionyard',hp:100,process:'departing',missionStage:4,elapsed:3000};
 const tick=(extra={})=>advanceVolumeMissionView(view,{focus,point,unit,dt:50,...extra});
 beginVolumeMissionView(view,unit.id);for(let i=0;i<30;i++)tick();
 tick({manual:true});for(let i=0;i<100;i++)tick();assert.deepEqual(tick(),{focus,zoom:1});
 beginVolumeMissionView(view,unit.id);assert.deepEqual(tick({point:[1000,0,3072]}),{focus,zoom:1});assert.equal(view.unitId,null);
 beginVolumeMissionView(view,unit.id);for(let i=0;i<30;i++)tick();assert.deepEqual(tick({locked:true}),{focus,zoom:1});assert.equal(view.unitId,null);
 resetVolumeMissionView(view);assert.deepEqual(tick(),{focus,zoom:1});
});
test('gentle framing keeps a late visible art silhouette on screen without changing yaw or pitch',()=>{
 const state=createVolumeMissionView(),focus=[0,0,3072],frame=planetTangentBasis(focus),point=vadd(focus,vscale(frame.forward,170)),unit={id:'yard',kind:'missionyard',hp:100,process:'departing',missionStage:4,elapsed:7200};
 beginVolumeMissionView(state,unit.id);let pose;
 for(let i=0;i<50;i++)pose=advanceVolumeMissionView(state,{focus,point,unit,dt:50});
 const normal=makePlanetCamera(focus,frame,{yaw:0,pitch:Math.PI/4,distance:580,perspective:.16,zoom:1}),framed=makePlanetCamera(pose.focus,frame,{yaw:0,pitch:Math.PI/4,distance:580,perspective:.16,zoom:pose.zoom});
 const tip=vadd(point,vscale(frame.up,410));const a=projectPlanetPoint(normal,tip),b=projectPlanetPoint(framed,tip);assert.ok(b.y>a.y+100&&b.y>0&&b.y<800);assert.equal(framed.yaw,normal.yaw);assert.equal(framed.pitch,normal.pitch);
});
test('observation briefly widens a close camera but never forces an already-wide view to zoom in',()=>{
 const view=createVolumeMissionView(),focus=[0,0,3072],point=[50,150,3068],unit={id:'yard',kind:'missionyard',hp:100,process:'departing',missionStage:4,elapsed:3000};
 beginVolumeMissionView(view,unit.id);let pose;
 for(let i=0;i<80;i++)pose=advanceVolumeMissionView(view,{focus,point,unit,dt:50,baseZoom:1.9});
 assert.ok(pose.zoom*1.9<.78&&pose.zoom*1.9>.75);
 pose=advanceVolumeMissionView(view,{focus,point,unit,dt:50,baseZoom:.5});assert.equal(pose.zoom,1);
});

test('late authority frame catches up to the visible cinematic without stealing manual camera control',()=>{
 const view=createVolumeMissionView(),focus=[0,0,3072],point=[50,150,3068],unit={id:'yard',kind:'missionyard',hp:100,process:'departing',missionStage:4,elapsed:2700};
 beginVolumeMissionView(view,unit.id);const pose=advanceVolumeMissionView(view,{focus,point,unit,dt:20});assert.ok(view.strength>.6&&pose.zoom<.82);
 advanceVolumeMissionView(view,{focus,point,unit,dt:20,manual:true});assert.equal(view.unitId,null);
 for(let i=0;i<100;i++)advanceVolumeMissionView(view,{focus,point,unit,dt:50});assert.equal(view.strength,0);
});
