import test from 'node:test';
import assert from 'node:assert/strict';
import {caveDistanceField,caveFloor,caveWallObscures,updateCaveOcclusion,caveWallContours,wallDepthAtX} from './cave-visual.js';
test('cave material uses original walkable cells and fades into solid rock',()=>{
  const map=['#####','#...#','#.c.#','#####'].map(x=>[...x]);
  const distance=caveDistanceField(map,64);
  assert.equal(caveFloor(map,96,96),true);
  assert.equal(caveFloor(map,32,96),false);
  assert.equal(caveFloor(map,160,160),true);
  assert.ok(distance(96,96)>0);
  assert.ok(distance(32,96)<0);
  assert.ok(Math.abs(distance(64,96))<.001);
  assert.ok(distance(96,96)>distance(65,96));
  assert.ok(distance(-600,-600)<0);
});
test('foreground walls fade only when an actor is behind and overlap is possible',()=>{
  const wall={left:20,right:100,top:50,bottom:112,depthY:100};
  assert.equal(caveWallObscures(wall,{x:60,y:95}),true);
  assert.equal(caveWallObscures(wall,{x:60,y:104}),false);
  assert.equal(caveWallObscures(wall,{x:130,y:95}),false);
  const image={scene:true,alpha:1,setAlpha(v){this.alpha=v;}};
  const scene={caveForeground:[{...wall,image}]};
  for(let i=0;i<60;i++)updateCaveOcclusion(scene,[{x:60,y:95}],16);
  assert.ok(Math.abs(image.alpha-.50)<.01);
  for(let i=0;i<60;i++)updateCaveOcclusion(scene,[{x:130,y:95}],16);
  assert.ok(Math.abs(image.alpha-1)<.01);
});
test('all 90-degree wall junctions share their exact bevel and cap geometry',()=>{
  const map=['######','#..#.#','#....#','##...#','######'].map(s=>[...s]);
  const loops=caveWallContours(map,64);
  assert.ok(loops.length>0);
  for(const loop of loops)for(let i=0;i<loop.length;i++){
    const a=loop[i],b=loop[(i+1)%loop.length];
    assert.deepEqual(a.b,b.a);
    assert.deepEqual(a.samples.at(-1),b.samples[0]);
  }
});
test('diagonally touching rooms do not get bridged through blocked cells',()=>{
  const map=['####','#.##','##.#','####'].map(s=>[...s]);
  const loops=caveWallContours(map);
  assert.equal(loops.length,2);
  assert.deepEqual(loops.map(x=>x.length),[4,4]);
});
test('corner bevels do not get a doubled projection or a long spike',()=>{
  const map=['######','#..#.#','#....#','##...#','######'].map(s=>[...s]);
  for(const loop of caveWallContours(map))for(const e of loop)for(const p of e.samples){
    assert.ok(Math.hypot(p.cap.x-p.foot.x,p.cap.y-p.foot.y)<85);
    assert.ok(Math.hypot(p.ledge.x-p.foot.x,p.ledge.y-p.foot.y)<72);
  }
});
test('corner caps taper into compact shared bevels instead of sticking out',()=>{
  const map=['########','#..##..#','#......#','###..###','########'].map(s=>[...s]);
  let corners=0;
  for(const loop of caveWallContours(map))for(const e of loop)for(const p of e.samples){
    const thickness=Math.hypot(p.cap.x-p.ledge.x,p.cap.y-p.ledge.y);
    assert.ok(thickness<9,'cap thickness '+thickness);
    if(p.corner){corners++;assert.ok(thickness<1);assert.ok(Math.abs(p.ledge.x-p.foot.x)<6);}
  }
  assert.ok(corners>4);
});
test('thin foreground slivers trigger occlusion but walls behind the actor do not',()=>{
  const sliver={left:35,right:90,top:45,bottom:95,depthY:110,polygons:[[{x:35,y:72},{x:90,y:73.3},{x:90,y:74.3},{x:35,y:73}]]};
  assert.equal(caveWallObscures(sliver,{x:60,y:95}),true);
  assert.equal(caveWallObscures(sliver,{x:145,y:95}),false);
  const feet={left:40,right:80,top:90,bottom:104,depthY:90,polygons:[[{x:40,y:90},{x:80,y:91},{x:80,y:104},{x:40,y:103}]]};
  assert.equal(caveWallObscures(feet,{x:60,y:100}),false);
});
test('actual painted actor spans determine overlap, not a broad proximity box',()=>{
  const wall={left:0,right:10,top:0,bottom:10,depthY:30,polygons:[[{x:0,y:0},{x:10,y:0},{x:10,y:10},{x:0,y:10}]]};
  assert.equal(caveWallObscures(wall,{x:5,y:20,occlusionSpans:[[9,-18,11,-16]]}),false);
  assert.equal(caveWallObscures(wall,{x:5,y:20,occlusionSpans:[[-2,-18,1,-16]]}),true);
  assert.equal(caveWallObscures({...wall,depthY:19},{x:5,y:20,occlusionSpans:[[-2,-18,1,-16]]}),false);
  const image={scene:true,alpha:.5,setAlpha(v){this.alpha=v;}};
  const neighbor={...image,alpha:1};
  const scene={caveForeground:[{...wall,image,loop:1,index:0,loopLength:4},{...wall,left:80,right:100,image:neighbor,loop:1,index:1,loopLength:4}]};
  updateCaveOcclusion(scene,[{x:5,y:20,occlusionSpans:[[9,-18,11,-16]]}],16);
  assert.ok(image.alpha>.5&&image.alpha<1);
  for(let i=0;i<60;i++)updateCaveOcclusion(scene,[{x:5,y:20,occlusionSpans:[[9,-18,11,-16]]}],16);
  assert.equal(image.alpha,1);
  updateCaveOcclusion(scene,[{x:5,y:20,occlusionSpans:[[-2,-18,1,-16]]}],16);
  assert.equal(neighbor.alpha,1);
});
test('an actor sorts against the local wall contact without moving the wall',()=>{
  const wall={left:0,right:60,top:-30,bottom:40,depthY:42,footline:[{x:0,y:0},{x:60,y:40}],
    polygons:[[{x:0,y:0},{x:60,y:40},{x:60,y:10},{x:0,y:-30}]]};
  assert.equal(wallDepthAtX(wall,15),10);
  assert.equal(caveWallObscures(wall,{x:15,y:14,occlusionSpans:[[-2,-8,2,-4]]}),false);
  assert.equal(caveWallObscures(wall,{x:15,y:8,occlusionSpans:[[-2,-8,2,-4]]}),true);
  const image={scene:true,depth:10042,alpha:1,setAlpha(v){this.alpha=v;},setDepth(v){this.depth=v;}};
  const actor={x:15,y:14,depth:10014.01,occlusionSpans:[[-2,-8,2,-4]]};
  updateCaveOcclusion({caveForeground:[{...wall,image}]},[actor],16);
  assert.equal(image.alpha,1);
  assert.equal(image.depth,10042);
  assert.ok(actor.depth>image.depth);
});