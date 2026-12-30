import test from 'node:test';
import assert from 'node:assert/strict';
import {SurfaceCameraRig,CAMERA_HEIGHT_FRAMING,applyCameraFrame} from './surface-camera.js';
import {terrainHeight,projectSurface} from '../shared/simulation/terrain.js';
test('camera follows elevation, has bounded lead, and settles after a slope',()=>{
  const rig=new SurfaceCameraRig();
  const start={x:1234,y:832},end={x:1600,y:500};
  const first=rig.reset(start);
  assert.ok(terrainHeight(end.x,end.y)>terrainHeight(start.x,start.y)+40);
  let frame=first;
  for(let i=1;i<=180;i++){
    const p={x:start.x+(end.x-start.x)*i/180,y:start.y+(end.y-start.y)*i/180};
    frame=rig.update(p,16,true);
    const foot=projectSurface(p.x,p.y);
    assert.ok(Math.hypot(frame.x-foot.x,frame.y-foot.y)<=48.00001);
  }
  assert.ok(rig.elevation>terrainHeight(start.x,start.y)+35);
  assert.equal(rig.zoomFactor,1);
  for(let i=0;i<80;i++)frame=rig.update(end,16,false);
  const foot=projectSurface(end.x,end.y);
  assert.ok(Math.abs(frame.x-foot.x)<.2);
  assert.ok(Math.abs(frame.y-(foot.y-terrainHeight(end.x,end.y)*CAMERA_HEIGHT_FRAMING))<.2);
  for(let i=179;i>=0;i--){
    const p={x:start.x+(end.x-start.x)*i/180,y:start.y+(end.y-start.y)*i/180};
    rig.update(p,16,true);
  }
  for(let i=0;i<80;i++)rig.update(start,16,false);
  assert.ok(Math.abs(rig.elevation-terrainHeight(start.x,start.y))<.2);
});
test('idle correction noise cannot make the camera shake at a collider',()=>{
  const rig=new SurfaceCameraRig(),p={x:810,y:980};
  const a=rig.reset(p);
  for(let i=0;i<100;i++){
    const b=rig.update({x:p.x+(i%2?.18:-.18),y:p.y},16,false);
    assert.ok(Math.abs(b.x-a.x)<.03);assert.ok(Math.abs(b.y-a.y)<.03);
  }
});
test('teleports reset camera without slowly travelling across the map',()=>{
  const rig=new SurfaceCameraRig();rig.reset({x:1000,y:800});
  const p={x:1720,y:400},frame=rig.update(p,16,true),foot=projectSurface(p.x,p.y);
  assert.equal(frame.reset,true);
  assert.ok(Math.abs(frame.x-foot.x)<.001);
  assert.ok(Math.abs(frame.y-foot.y+terrainHeight(p.x,p.y)*CAMERA_HEIGHT_FRAMING)<.001);
});
test('the camera descends into negative elevation and returns to level ground',()=>{
  const rig=new SurfaceCameraRig(),plain={x:730,y:1050},basin={x:310,y:1510};
  rig.reset(plain);
  assert.ok(terrainHeight(basin.x,basin.y)<-50);
  for(let i=1;i<=200;i++)rig.update({x:plain.x+(basin.x-plain.x)*i/200,y:plain.y+(basin.y-plain.y)*i/200},16,true);
  for(let i=0;i<80;i++)rig.update(basin,16,false);
  assert.ok(rig.elevation< -50);
  const foot=projectSurface(basin.x,basin.y);
  assert.ok(rig.anchor.y>foot.y+10);
  assert.equal(rig.zoomFactor,1);
  for(let i=199;i>=0;i--)rig.update({x:plain.x+(basin.x-plain.x)*i/200,y:plain.y+(basin.y-plain.y)*i/200},16,true);
  for(let i=0;i<80;i++)rig.update(plain,16,false);
  assert.ok(Math.abs(rig.elevation-terrainHeight(plain.x,plain.y))<.2);
});
test('underground camera uses the same damping on a flat reference plane',()=>{
  const rig=new SurfaceCameraRig(false);
  rig.reset({x:1600,y:300});
  for(let i=1;i<30;i++)rig.update({x:1600+i*2,y:300+i},16,true);
  assert.equal(rig.elevation,0);
  assert.ok(Math.hypot(rig.lead.x,rig.lead.y)>1);
  for(let i=0;i<80;i++)rig.update({x:1658,y:329},16,false);
  assert.equal(rig.elevation,0);
  assert.equal(rig.zoomFactor,1);
  assert.deepEqual(rig.lead,{x:0,y:0});
});

test('hard camera lock holds the exact displayed character foot through slopes, movement and yaw-independent flat scenes',()=>{
 let locked=true;
 const terrain={height:(x,y)=>Math.sin(x*.025)*32+y*.11};
 for(const relief of [terrain,false,true]){
   const rig=new SurfaceCameraRig(relief,()=>locked);
   for(let i=0;i<60;i++){
     const p={x:780+i*2.7,y:930+i*1.1},frame=rig.update(p,16,i%2===0);
     const h=relief===true?terrainHeight(p.x,p.y):relief?relief.height(p.x,p.y):0;
     const flat=new SurfaceCameraRig(false,()=>true).reset(p);
     assert.equal(frame.reset,true);assert.ok(Math.abs(frame.x-flat.x)<1e-8);assert.ok(Math.abs(frame.y-(flat.y-h))<1e-8);
     assert.equal(rig.elevation,h);assert.deepEqual(rig.lead,{x:0,y:0});
   }
   locked=false;const frame=rig.update({x:944,y:995},16,true);assert.equal(frame.reset,false);
   locked=true;
 }
});

test('hard lock bypasses camera bounds and restores them on return to smooth mode',()=>{
 let locked=true;const rig=new SurfaceCameraRig(false,()=>locked),b={x:0,y:0,width:20,height:20};
 const c={useBounds:true,getBounds:()=>b,removeBounds(){this.useBounds=false},setBounds(x,y,width,height){assert.deepEqual({x,y,width,height},b);this.useBounds=true},centerOn(x,y){assert.equal(this.useBounds,false);this.x=x;this.y=y;}};
 const anchor={setPosition(x,y){this.x=x;this.y=y}};
 const frame=rig.update({x:100,y:100},16,true);applyCameraFrame(rig,c,anchor,frame);
 assert.equal(c.useBounds,false);assert.equal(c.x,frame.x);assert.equal(c.y,frame.y);
 locked=false;applyCameraFrame(rig,c,anchor,rig.update({x:100,y:100},16,false));assert.equal(c.useBounds,true);
});
