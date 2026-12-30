import test from 'node:test';
import assert from 'node:assert/strict';
import {placeMistBanks,splitMistBank,mistBankAt,mistBankQuad,caveFogPolygons,caveMistVisible} from './fog-world.js';
import {surveyCave} from '../shared/simulation/cave-layout.js';

test('world fog placement is deterministic, bounded and favours sheltered low ground',()=>{
  const opts={width:2240,height:1920,seed:123,elevation:(x,y)=>x<1120?-45:55};
  const a=placeMistBanks(opts),b=placeMistBanks(opts);assert.deepEqual(a,b);assert.ok(a.length<=32&&a.length>10);
  const low=a.filter(p=>p.x<1120),high=a.filter(p=>p.x>=1120);assert.ok(low.length&&high.length);
  assert.ok(Math.min(...low.map(b=>b.density))>Math.max(...high.map(b=>b.density)));
  for(const p of a)for(const t of [0,1000,10000,1e6]){
    const v=mistBankAt(p,t);assert.ok(v.x>=0&&v.x<=opts.width&&v.y>=0&&v.y<=opts.height);
    assert.ok(Math.hypot(v.x-p.x,v.y-p.y)<=p.drift*1.15+.01);assert.ok(v.alpha>0&&v.alpha<=1);
  }
});
test('cave banks remain in open floor at every point of the wind cycle',()=>{
  for(let seed=0;seed<64;seed++){
    const l=surveyCave(1,seed),r=l.relief;
    const banks=placeMistBanks({width:r.width,height:r.heightUnits,elevation:r.height,open:l.open,seed,underground:true});
    assert.ok(banks.length>0&&banks.length<=38);
    for(const bank of banks)for(let t=0;t<45_000;t+=1500){
      const b=mistBankAt(bank,t);assert.ok(l.open(b.x,b.y,10));
    }
  }
});


test('ellipsoid projections retain cross section through every orbit angle',()=>{
  const bank={width:240,height:80,heading:0,airborne:true};
  const first=mistBankQuad(bank,0),last=mistBankQuad(bank,360);
  for(let yaw=0;yaw<=360;yaw+=1){
    const p=mistBankQuad(bank,yaw),width=Math.hypot(p[1].x-p[0].x,p[1].y-p[0].y),height=Math.hypot(p[2].x-p[0].x,p[2].y-p[0].y);
    assert.ok(height/width>=.429);assert.ok(width>140);assert.deepEqual(p.map(({u,v})=>[u,v]),first.map(({u,v})=>[u,v]));
    if(yaw>0){const prev=mistBankQuad(bank,yaw-1);assert.ok(p.every((v,i)=>Math.hypot(v.x-prev[i].x,v.y-prev[i].y)<6));}
  }
  assert.ok(first.every((v,i)=>Math.hypot(v.x-last[i].x,v.y-last[i].y)<1e-7));
  assert.ok(Math.abs(mistBankQuad(bank,90)[1].y-mistBankQuad(bank,90)[0].y)>100);
});

test('local banks split into smaller independent wisps which remain in cave passages',()=>{
  for(let seed=0;seed<64;seed++){
    const l=surveyCave(1,seed),r=l.relief;
    for(const bank of placeMistBanks({width:r.width,height:r.heightUnits,elevation:r.height,open:l.open,seed,underground:true})){
      const wisps=splitMistBank(bank,l.open);assert.equal(wisps.length,2);
      assert.notEqual(wisps[0].phase,wisps[1].phase);assert.ok(wisps.every(w=>w.width<bank.width*.6));
      for(const w of wisps)for(let t=0;t<45_000;t+=1500){const v=mistBankAt(w,t);assert.ok(l.open(v.x,v.y,8));}
    }
  }
});


test('airborne wisps have vertical thickness and room to float',()=>{
  const bank={x:100,y:100,width:240,height:80,heading:0,drift:10,phase:0,speed:.0004,variant:0,lift:12,density:.8};
  const [low,high]=splitMistBank(bank);
  assert.equal(low.airborne,false);assert.equal(high.airborne,true);assert.ok(high.lift-low.lift>20);
  const q=mistBankQuad(high,90);assert.ok(Math.abs(q[2].y-q[0].y)>15);
  assert.notEqual(mistBankAt(high,0).rise,mistBankAt(high,1000).rise);
  const blocked=splitMistBank(bank,(_x,_y,r)=>r<40);assert.ok(blocked.every(p=>!p.airborne));
});

test('cave fog mask never exposes buried deposits; actual excavation immediately becomes air',()=>{
  for(const sector of [1,2,3])for(const seed of [54,10000,8237]){
    const layout=surveyCave(sector,seed),cols=layout.grid[0].length;
    const polygons=()=>caveFogPolygons(layout,(x,y)=>({x,y}));
    const ids=()=>new Set(polygons().map(p=>p.row*cols+p.col));
    const before=ids(),deposit=layout.digSites[0].ids[0];
    assert.equal(before.has(deposit),false);
    for(const [y,row] of layout.grid.entries())for(const [x,cell] of row.entries()){
      assert.equal(before.has(y*cols+x),cell!=='#'&&cell!=='d');
    }
    const solid=layout.grid.flat().findIndex((c,id)=>c==='#'&&id>cols);
    layout.dug.add(deposit);layout.dug.add(solid);
    const after=ids();assert.equal(after.size,before.size+2);
    assert.ok(after.has(deposit)&&after.has(solid));
  }
});
test('far surface fog is coordinate-addressed, bounded, and independent of total world area',async()=>{
 const {nearbyMistBanks}=await import('./fog-world.js');
 const opts={width:16384,height:16384,elevation:(x,y)=>Math.sin(x/500)*25+Math.cos(y/600)*18,seed:123,radius:1800,max:56};
 const a=nearbyMistBanks({...opts,position:{x:12000,y:12000}}),b=nearbyMistBanks({...opts,position:{x:12200,y:12000}});
 assert.ok(a.length<=56&&a.length>5);assert.deepEqual(a,nearbyMistBanks({...opts,position:{x:12000,y:12000}}));
 const overlap=a.filter(v=>b.some(w=>w.id===v.id));assert.ok(overlap.length>=a.length*.65);
 for(const v of overlap)assert.deepEqual(v,b.find(w=>w.id===v.id));
 let reads=0;nearbyMistBanks({...opts,width:65536,height:65536,position:{x:32000,y:32000},elevation:(x,y)=>{reads++;return 0;}});
 assert.ok(reads<6000,`fog sampled ${reads} distant cells`);
});

test('sealed annex has neither visible bank anchors nor fog mask until actual rock opens it',()=>{
 for(const sector of [4,10,24]){const l=surveyCave(sector,10000),a=l.annexes[0],cols=l.grid[0].length,id=a.chamber[0],p={x:(id%cols+.5)*64,y:(Math.floor(id/cols)+.5)*64};
  assert.equal(caveMistVisible(l,p),false);assert.equal(caveMistVisible(l,l.exit,p),false);
  assert.ok(!caveFogPolygons(l,(x,y)=>({x,y})).some(q=>q.row*cols+q.col===id));
  l.dug.add(a.gateId);assert.equal(caveMistVisible(l,p),true);
  assert.ok(caveFogPolygons(l,(x,y)=>({x,y})).some(q=>q.row*cols+q.col===id));
 }
});
