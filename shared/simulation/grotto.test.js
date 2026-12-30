import test from 'node:test';
import assert from 'node:assert/strict';
import {surveyCave,centerOf} from './cave-layout.js';
import {createMatch,addPlayer,applyCommand} from './match.js';
import {caveCanStand} from './cave.js';

test('256 caves are connected with deposits intact and have a safe exit',()=>{
  const unique=new Set();
  for(let seed=0;seed<256;seed++){
    const {grid,rooms,exit}=surveyCave(1,seed);
    assert.deepEqual(grid,surveyCave(1,seed).grid);
    unique.add(grid.flat().join(''));
    const cols=grid[0].length,queue=[[rooms[0].x,rooms[0].y]],seen=new Set();
    for(let i=0;i<queue.length;i++){
      const [x,y]=queue[i],id=y*cols+x;
      if(seen.has(id)||['#','c'].includes(grid[y][x]))continue;
      seen.add(id);
      queue.push([x+1,y],[x-1,y],[x,y+1],[x,y-1]);
    }
    for(const [j,row] of grid.entries())for(const [i,tile] of row.entries()){
      if(tile==='#')continue;
      if(tile==='c')assert.ok([1,-1,cols,-cols].some(k=>seen.has(j*cols+i+k)));
      else assert.ok(seen.has(j*cols+i),'isolated cell in '+seed);
      if(tile==='h'||tile==='c'){
        const p=centerOf(i,j);
        assert.ok(Math.hypot(exit.x-p.x,exit.y-64-p.y)>200);
      }
    }
    assert.equal(grid[Math.floor(exit.y/64)+1][Math.floor(exit.x/64)],'#');
  }
  assert.equal(unique.size,256);
});
test('four players enter separately, solid crystals block, exit returns to this seed',()=>{
  const match=createMatch(0,337),entry=match.terrain.entry;
  const players=Array.from({length:4},(_,i)=>addPlayer(match,String(i)));
  for(const p of players){
    Object.assign(p,entry);
    assert.equal(applyCommand(match,p,{type:'cave-door'}).error,null);
    assert.ok(caveCanStand(match.cave.layout,match.cave.veins,p.x,p.y));
  }
  assert.equal(new Set(players.map(p=>p.x+','+p.y)).size,4);
  const {x,y}=match.cave.veins[0];
  assert.ok(!caveCanStand(match.cave.layout,match.cave.veins,x,y));
  assert.ok(caveCanStand(match.cave.layout,[],x,y));
  Object.assign(players[0],match.cave.layout.exit);
  assert.equal(applyCommand(match,players[0],{type:'cave-door'}).error,null);
  assert.equal(players[0].x,entry.x);
  assert.equal(players[0].y,entry.y);
});
