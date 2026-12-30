import test from 'node:test';
import assert from 'node:assert/strict';
import {surveyCave,centerOf} from '../shared/simulation/cave-layout.js';
import {caveCanStand} from '../shared/simulation/cave.js';
import {worldAim,worldShot,projectShot} from '../shared/simulation/shot.js';
import {withYaw,project} from './projection.js';
import {caveDirection,caveWorldGrade} from '../shared/simulation/cave-relief.js';
import {moveActor,RADIUS} from '../shared/simulation/world.js';
import {caveWallContours,caveWallObscures,createCaveWalls,caveCoverage,updateCaveOcclusion,sortCaveDecor,caveSlopeFacets,caveDistanceField} from './cave-visual.js';
import {makeHeightField} from './height-perspective.js';
import {caveAttackPath} from './cave-effects.js';

const angles=[-30,15,60,150,240];
const near=(a,b)=>assert.ok(Math.abs(a-b)<.0001,a+' != '+b);

test('seeded floors have bounded slopes, a clear landing and reachable veins',()=>{
  for(let seed=0;seed<64;seed++){
    const sector=1+seed%5,layout=surveyCave(sector,seed);
    const {grid,exit,relief}=layout,again=surveyCave(sector,seed).relief;
    const h=relief.height,veins=[];
    for(const [j,row] of grid.entries())for(const [i,tile] of row.entries()){
      if(tile==='c')veins.push(centerOf(i,j));
    }
    for(let y=0;y<=relief.heightUnits;y+=32)for(let x=0;x<=relief.width;x+=32){
      const z=h(x,y);
      assert.equal(z,again.height(x,y));
      assert.ok(Math.abs(z-h(x+32,y))<=8.001&&Math.abs(z-h(x,y+32))<=8.001);
    }
    for(const dx of [-24,0,24]){
      assert.ok(caveCanStand(layout,veins,exit.x+dx,exit.y-64));
      near(h(exit.x+dx,exit.y-64),0);
    }
    // Flood at half-tile spacing, including the space alongside solid crystals.
    const flood=()=>{
      const queue=[exit],visited=new Set();
      for(const {x,y} of queue){
        for(const [a,b] of [[x+32,y],[x-32,y],[x,y+32],[x,y-32]]){
          const id=a+b*4096;
          if(visited.has(id)||!caveCanStand(layout,veins,a,b))continue;
          if(!caveCanStand(layout,veins,(x+a)/2,(y+b)/2))continue;
          visited.add(id);queue.push({x:a,y:b});
        }
      }
      return {queue,visited};
    };
    const {queue,visited}=flood(),annexVeins=new Set(layout.annexes.flatMap(a=>a.obstacles));
    for(const p of veins){
      assert.ok(!caveCanStand(layout,veins,p.x,p.y));
      const id=Math.floor(p.y/64)*grid[0].length+Math.floor(p.x/64);
      if(annexVeins.has(id))assert.ok(!queue.some(q=>Math.hypot(p.x-q.x,p.y-q.y)<56),'sealed annex vein reachable before gate '+seed);
      else assert.ok(queue.some(q=>Math.hypot(p.x-q.x,p.y-q.y)<56),'unreachable native vein '+seed);
    }
    for(const r of layout.rooms)assert.ok(visited.has((r.x+.5)*64+(r.y+.5)*64*4096));
    for(const a of layout.annexes)layout.dug.add(a.gateId);
    if(layout.annexes.length){const opened=flood().queue;for(const p of veins)assert.ok(opened.some(q=>Math.hypot(p.x-q.x,p.y-q.y)<56),'unreachable after gates opened '+seed);}
  }
});

test('wall joints, local occlusion and lens follow identical elevated triangles during orbit',()=>{
  const {grid,relief}=surveyCave(1,133),workspace={};
  let crest;
  for(const angle of angles)withYaw(angle,()=>{
    const field=makeHeightField(relief.width,relief.heightUnits,12,true,workspace,relief);
    const loops=caveWallContours(grid,64,relief);
    const heights=[];
    for(const loop of loops)for(const [i,edge] of loop.entries()){
      assert.equal(edge.samples.at(-1),loop[(i+1)%loop.length].samples[0]);
      for(const {foot,cap} of edge.samples){
        heights.push(cap.z);
        const p=relief.project(foot.wx,foot.wy);
        near(foot.x,p.x);near(foot.y,p.y);
        assert.ok(Math.abs(field.heightAt(p.x,p.y)-foot.z)<4);
      }
      const {foot,mid}=edge.samples[3],b=edge.samples[4];
      const wall={left:Math.min(foot.x,b.foot.x,mid.x,b.mid.x),right:Math.max(foot.x,b.foot.x,mid.x,b.mid.x),
        top:Math.min(mid.y,b.mid.y),bottom:Math.max(foot.y,b.foot.y),
        polygons:[[foot,b.foot,b.mid,mid]],footline:[foot,b.foot]};
      assert.equal(caveWallObscures(wall,{x:foot.x,y:wall.bottom+2}),false);
      if(Math.abs(b.foot.x-foot.x)>3)assert.ok(caveWallObscures(wall,{x:foot.x,y:foot.y-1}));
    }
    if(crest)assert.deepEqual(heights,crest);
    crest=heights;
  });
});

test('cave aim, tracer and attack path stay anchored on slopes at every yaw',()=>{
  const layout=surveyCave(2,57),{relief}=layout;
  for(const angle of angles)withYaw(angle,()=>{
    for(const room of layout.rooms){
      const a=centerOf(room.x,room.y),b={x:a.x+29.7,y:a.y+12.6};
      const aim=worldAim(relief.project(b.x,b.y,9),layout);
      near(aim.x,b.x);near(aim.y,b.y);
      const {round}=worldShot(a,aim,[b],{range:150},0,layout);
      assert.equal(round.enemy,b);
      projectShot(round,layout);
      near(round.end.y,relief.project(b.x,b.y,9).y);
      const path=caveAttackPath(layout,a.x,a.y,1,0,28);
      assert.deepEqual(path.b,relief.project(a.x+28,a.y));
    }
  });
});

test('player slides flush along the exit wall and a solid vein even on long frames',()=>{
  const layout=surveyCave(1,17),{exit}=layout;
  for(const ms of [8,16,50]){
    const p={x:exit.x,y:exit.y};
    const clear=(x,y)=>caveCanStand(layout,[],x,y);
    for(let i=0;i<Math.ceil(180/ms);i++)moveActor(p,{x:.35,y:1},ms,clear);
    near(p.y,exit.y+32-RADIUS);
    assert.ok(p.x>exit.x+14&&clear(p.x,p.y));
    const vein={x:exit.x,y:exit.y-64};
    moveActor(p,{x:0,y:-1},500,(x,y)=>caveCanStand(layout,[vein],x,y));
    assert.ok(p.y>=vein.y+16&&p.y<=vein.y+16+RADIUS+.001);
    assert.ok(caveCanStand(layout,[vein],p.x,p.y));
  }
});

test('wall alpha follows actual painted coverage, with no fade in holes or in front',()=>{
  const image={scene:true,alpha:1,setAlpha(a){this.alpha=a;},setDepth(d){this.depth=d;}};
  const mask={x:0,y:0,width:4,height:1,bits:Uint8Array.of(1,0,0,1)};
  const wall={left:0,right:6.4,top:0,bottom:1.6,depthY:9,image,mask};
  const scene={caveForeground:[wall]};
  const a={x:2,y:5,occlusionSpans:[[0,-5,1.6,-3.4]]};
  const tick=()=>updateCaveOcclusion(scene,[a],16);
  tick();assert.equal(image.alpha,1);
  a.x=1.44;
  near(caveCoverage(wall,a),.1);
  tick();assert.equal(image.alpha,1);
  // Twenty percent is enough to start a subtle fade, without hiding the wall.
  a.x=1.28;near(caveCoverage(wall,a),.2);
  tick();assert.ok(image.alpha>.85&&image.alpha<1);
  a.x=0;tick();assert.ok(image.alpha>.6&&image.alpha<.94);
  for(let i=0;i<24;i++)tick();
  near(image.alpha,.5);
  a.y=10;a.occlusionSpans=[[0,-10,1.6,-8.4]];
  tick();assert.ok(image.alpha>.5&&image.alpha<1);
  for(let i=0;i<60;i++)tick();
  assert.equal(image.alpha,1);
});

test('atlas masks follow painted rock across four camera angles',()=>{
  const layout=surveyCave(1,17);
  const scene={layout,sys:{settings:{key:'test'}},textures:{createCanvas:()=>({
    refresh(){},setFilter(){},add(){},context:{save(){},restore(){},beginPath(){},rect(){},clip(){},translate(){},fillRect(){}}
  })},add:{image:()=>({
    setOrigin(){return this;},setScale(){return this;},setDepth(d){this.depth=d;return this;},setName(){return this;},once(){}
  })}};
  for(const yaw of [-30,60,150,240])withYaw(yaw,()=>{
    createCaveWalls(scene,null,layout.grid,64);
    for(const wall of scene.caveForeground){
      const {mask}=wall;
      const at=mask.bits.indexOf(1);
      assert.ok(at>=0);
      const actor={x:mask.x+(at%mask.width)*1.6,y:mask.y+Math.floor(at/mask.width)*1.6,
        occlusionSpans:[[0,0,1.6,1.6]]};
      near(caveCoverage(wall,actor),1);
      actor.x=mask.x;actor.y=mask.y;
      near(caveCoverage(wall,actor),0);
    }
  });
});


test('only actual foreground pixels move or fade, and recovery is gradual',()=>{
  const image=()=>({scene:true,visible:true,alpha:1,depth:10020,setDepth(v){this.depth=v;},setAlpha(v){this.alpha=v;}});
  const shape={left:0,right:16,top:0,bottom:16,depthY:20,footline:[{x:0,y:18},{x:16,y:20}]};
  const full={x:0,y:0,width:10,height:10,bits:new Uint8Array(100).fill(1)};
  const blank={...full,bits:new Uint8Array(100)};
  const wall={...shape,mask:full,front:true,image:image()};
  const neighbor={...shape,mask:blank,front:true,image:image()};
  const rear={...shape,mask:full,front:false,image:image()};
  const scene={caveForeground:[wall,neighbor,rear]};
  const actor={x:8,y:16,depth:10016.01,occlusionSpans:[[-4,-12,4,-2]]};
  for(let i=0;i<60;i++)updateCaveOcclusion(scene,[actor],16);
  near(wall.image.alpha,.5);assert.equal(neighbor.image.alpha,1);assert.equal(neighbor.image.depth,10020);assert.equal(rear.image.alpha,1);
  actor.x=40;const before=wall.image.alpha;
  updateCaveOcclusion(scene,[actor],16);assert.ok(wall.image.alpha>before&&wall.image.alpha<1);
  for(let i=0;i<60;i++)updateCaveOcclusion(scene,[actor],16);
  assert.equal(wall.image.alpha,1);
});

test('garden sprites keep their local side of a wall when player changes wall draw depth',()=>{
  const wall={left:0,right:60,top:-30,bottom:45,depthY:42,footline:[{x:0,y:0},{x:60,y:40}],
    polygons:[[{x:0,y:-30},{x:60,y:-30},{x:60,y:45},{x:0,y:45}]],image:{scene:true,depth:10042}};
  const plant=(x,y)=>({scene:true,x,y,depth:10000+y,alpha:1,occlusionSpans:[[-3,-8,3,0]],setDepth(v){this.depth=v;}});
  const front=plant(15,13),behind=plant(50,28),scene={viewAngle:0,caveForeground:[wall],caveDecor:[front,behind]};
  sortCaveDecor(scene);assert.ok(front.depth>wall.image.depth&&behind.depth<wall.image.depth);
  wall.image.depth=10003;sortCaveDecor(scene);
  assert.ok(front.depth>wall.image.depth&&behind.depth<wall.image.depth);
  assert.equal(front.alpha,1);assert.equal(behind.alpha,1);assert.equal(front.y,13);assert.equal(behind.y,28);
});


test('moving along a corner never reverses adjacent wall draw order (seed 123)',()=>{
  const layout=surveyCave(1,123),scene={layout,sys:{settings:{key:'corner'}},textures:{createCanvas:()=>({refresh(){},setFilter(){},add(){},context:{save(){},restore(){},beginPath(){},rect(){},clip(){},translate(){},fillRect(){}}})},add:{image:()=>({scene:true,alpha:1,visible:true,setAlpha(a){this.alpha=a;return this;},setOrigin(){return this;},setScale(){return this;},setDepth(d){this.depth=d;return this;},setName(){return this;},once(){}})}};
  withYaw(-30,()=>{
    createCaveWalls(scene,null,layout.grid,64);
    const stable=scene.caveForeground.map(w=>w.image.depth);
    const player={occlusionSpans:Array.from({length:20},(_,i)=>[-6,-32+i*1.6,6,-30.4+i*1.6])};
    for(const [x,y] of [[496,80],[496,88],[488,96],[1712,80],[1712,88],[1616,96],[1632,96]]){
      Object.assign(player,layout.relief.project(x,y));
      updateCaveOcclusion(scene,[player],16);
      assert.deepEqual(scene.caveForeground.map(w=>w.image.depth),stable);
    }
  });
});


test('cave slope facets shade real inclined triangles but not flat ground',()=>{
  const flat=caveSlopeFacets({width:64,heightUnits:64,height:()=>0});
  const tilt=caveSlopeFacets({width:64,heightUnits:64,height:(x,y)=>.2*x+.15*y});
  const reverse=caveSlopeFacets({width:64,heightUnits:64,height:(x,y)=>-.2*x-.15*y});
  for(const [x,y] of [[16,8],[8,16],[48,40],[40,48]]){
    assert.equal(flat(x,y),0);assert.ok(tilt(x,y)>4);assert.ok(reverse(x,y)<-4);near(tilt(x,y),-reverse(x,y));
  }
});

test('cave movement cancels slope projection distortion, slows uphill and remains aligned at all yaws',()=>{
 for(const angle of angles)withYaw(angle,()=>{
   const {relief}=surveyCave(1,123);
   for(const room of surveyCave(1,123).rooms){const {x,y}=centerOf(room.x,room.y);
     for(const [dx,dy] of [[1,0],[0,1],[-1,0],[0,-1]]){
       const v=caveDirection(relief,x,y,dx,dy);assert.ok(Math.hypot(v.x,v.y)<=1.95);
       const grade=caveWorldGrade(relief,x,y,v.x,v.y);assert.ok(Math.abs(grade)<=.36);
       const a=relief.project(x,y),b=relief.project(x+v.x*.1,y+v.y*.1);
       assert.ok((b.x-a.x)*dx+(b.y-a.y)*dy>0);
     }
   }
   const slope={height:(x,y)=>x*.13+y*.12};
   const a=project(.13,.12),n=Math.hypot(a.x,a.y),dx=a.x/n,dy=a.y/n;
   const v1=caveDirection(slope,0,0,dx,dy),v2=caveDirection(slope,0,0,-dx,-dy);
   const apparent=v=>{const p=project(v.x,v.y);return Math.hypot(p.x,p.y-slope.height(v.x,v.y));};
   assert.ok(caveWorldGrade(slope,0,0,v1.x,v1.y)>0);assert.ok(apparent(v1)<apparent(v2));
 });
});

test('incremental cave boundary distance matches complete rebuild after successive ordinary wall cuts',()=>{
 const layout=surveyCave(1,8237),grid=layout.grid.map(r=>r.map(c=>c==='d'?'#':c));
 const current=caveDistanceField(grid,64);
 const changed=[];for(let y=2;y<grid.length-2;y++)for(let x=2;x<grid[0].length-2;x++){
  if(grid[y][x]==='#'&&grid[y][x+1]==='.'&&changed.length<4){grid[y][x]='.';changed.push({x,y});}
 }
 assert.ok(changed.length>0);const samples=current.update(grid,changed);assert.ok(samples>0);
 const rebuilt=caveDistanceField(grid,64);
 for(let y=-64;y<layout.relief.heightUnits+64;y+=13)for(let x=-64;x<layout.relief.width+64;x+=17)assert.equal(current(x,y),rebuilt(x,y));
});

import {paintSeamWallBrush} from './cave-visual.js';
import {PixelBrush} from './pixel-brush.js';
test('a natural exit wall is an actual clear aperture in painted rock, even in the neighbouring region renderer',()=>{
 const l=surveyCave(1,10000),map=l.grid,loops=caveWallContours(map,64,l.relief);
 const edge=loops.flat().find(e=>e.d===2&&map[e.a[1]-1]?.[e.b[0]]==='e');assert.ok(edge);
 // The middle of the opening must not be a black painted rock face.
 const drawn=[];let alpha=1;
 const brush=new PixelBrush({fillStyle(_c,a){alpha=a;},fillRect(x,y,w,h){if(alpha>=.75)drawn.push({x,y,w,h});}});
 paintSeamWallBrush(brush,l,edge,{x:0,y:0});
 const middle=edge.samples[3].mid;
 assert.ok(!drawn.some(r=>middle.x>=r.x&&middle.x<r.x+r.w&&middle.y>=r.y&&middle.y<r.y+r.h));
 assert.ok(drawn.length>0,'rock flanks remain painted');
});
