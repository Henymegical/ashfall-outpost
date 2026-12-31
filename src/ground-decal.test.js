import test from 'node:test';
import assert from 'node:assert/strict';
import {decalCorners,decalProjection,groundDecal} from './ground-decal.js';
import {BASE_YAW,withYaw,project} from './projection.js';

test('adjacent ore cells keep fixed local positions on the same rotating plane',()=>{
  const geometry=decalCorners(-30,-20,60,40);
  for(const yaw of [-30,-7,15,37,60,150,240,330])withYaw(yaw,()=>{
    const p=decalProjection(geometry);
    for(let i=0;i<4;i++){const expected=project(geometry[i].x,geometry[i].y);assert.ok(Math.hypot(p[i].x-expected.x,p[i].y-expected.y)<1e-8);}
    const delta=project(32,0),neighbor=project(128,96);
    const origin=project(96,96);
    assert.ok(Math.hypot(neighbor.x-origin.x-delta.x,neighbor.y-origin.y-delta.y)<1e-8);
  });
  const a=decalProjection(geometry,BASE_YAW),b=decalProjection(geometry,60);
  assert.notDeepEqual(a,b);
});
test('decal reuses its image, emits only two triangles and preserves depletion opacity',()=>{
  const image={x:100,y:100,scaleX:1.6,scaleY:1.6,displayOriginX:20,displayOriginY:13,
    displayWidth:64,displayHeight:41.6,alpha:.4};
  groundDecal(image);
  const textureRenderer={pipelines:{set:()=>pipe}},vertices=[];
  const pipe={setGameObject:()=>0,shouldFlush:()=>false,batchVert:(...args)=>vertices.push(args)};
  const camera={matrix:{getX:x=>x,getY:(x,y)=>y},scrollX:0,scrollY:0,alpha:1};
  withYaw(60,()=>image.renderWebGL(textureRenderer,image,camera));
  assert.equal(vertices.length,6);assert.ok(vertices.every(v=>(v[6]>>>24)===102));
  image.alpha=0;image.renderWebGL(textureRenderer,image,camera);
  assert.equal(vertices.length,6);
});
test('world optical zoom changes decal size by the same ratio as its neighboring geometry',()=>{
 const image={x:100,y:100,scaleX:1.6,scaleY:1.6,displayOriginX:20,displayOriginY:13,displayWidth:64,displayHeight:41.6,alpha:1};
 groundDecal(image);const vertices=[],pipe={setGameObject:()=>0,shouldFlush:()=>false,batchVert:(...args)=>vertices.push(args)},renderer={pipelines:{set:()=>pipe}},camera={matrix:{getX:x=>x,getY:(x,y)=>y},scrollX:0,scrollY:0,alpha:1};
 image.renderWebGL(renderer,image,camera);const base=vertices.splice(0);image.scaleX*=2;image.scaleY*=2;image.renderWebGL(renderer,image,camera);
 for(let i=0;i<6;i++)for(let j=0;j<2;j++)assert.ok(Math.abs((vertices[i][j]-100)-2*(base[i][j]-100))<1e-8);
});
