import test from 'node:test';
import assert from 'node:assert/strict';
import {createTerrain,withTerrain,projectSurface} from '../shared/simulation/terrain.js';
import {project,withYaw} from './projection.js';
import {captureSurfaceApron,attachSurfaceApron,updateSurfaceApron} from './transition-apron.js';
import {undergroundFrame} from '../shared/simulation/underground-topology.js';
test('the real surface sprites are bounded, stay world-aligned in all yaws and fade across the roof',()=>{
 const terrain=createTerrain(7),m=terrain.mouth,view={scene:true,texture:{key:'fern'},frame:{name:'__BASE'},scaleX:1.6,scaleY:1.6,originX:.5,originY:.7,alpha:1,y:5};
 withTerrain(terrain,()=>{
  const props=Array.from({length:60},(_,i)=>({kind:'tree',x:m.x+i,y:m.y+80,w:32,h:32,hp:3,view}));
  props.push({kind:'tree',x:20000,y:20000,w:32,h:32,hp:3,view});
  const data=captureSurfaceApron({props});assert.equal(data.length,48);assert.equal(data[0].key,'fern');
  const create=()=>({scene:true,setScale(){return this},setOrigin(){return this},setName(){return this},setPosition(x,y){this.x=x;this.y=y;return this},setDepth(d){this.depth=d;return this},setVisible(v){this.visible=v;return this},setAlpha(a){this.alpha=a;return this}});
  const scene={textures:{exists:()=>true},add:{image:create}},frame=undergroundFrame(terrain,'passage',1);scene.layout=frame.layout;
  scene.surfaceApronProps=attachSurfaceApron(scene,data,frame.offset);
  for(const yaw of [-30,60,150,240])withYaw(yaw,()=>{
   const p=data[0],image=scene.surfaceApronProps[0].image;image.orbitAnchor();
   const v=projectSurface(p.x,p.y),d=project(frame.offset.x,frame.offset.y);
   assert.ok(Math.abs(image.x-(v.x-d.x))<1e-8);assert.ok(Math.abs(image.y-(v.y-d.y+frame.offset.z))<1e-8);
  });
  const a=scene.surfaceApronProps[0].image;updateSurfaceApron(scene,{y:frame.layout.upper.y-12});assert.equal(a.alpha,1);
  updateSurfaceApron(scene,{y:frame.layout.upper.y-150});assert.ok(a.alpha>0&&a.alpha<1);
  updateSurfaceApron(scene,{y:frame.layout.upper.y-400});assert.equal(a.visible,false);
 });
});
