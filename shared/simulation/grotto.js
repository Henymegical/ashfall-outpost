import {mixSeed,randomSource} from './geography.js';

export function generateGrotto(seed,sector){
  const rand=randomSource(mixSeed(seed^Math.imul(sector,0x65da89b1)));
  const int=(a,b)=>a+Math.floor(rand()*(b-a+1));
  const grid=Array.from({length:28},()=>Array(36).fill('#'));
  const rooms=[{x:int(4,8),y:22,rx:3,ry:3}];
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const target=sector===1?int(7,11):sector===2?int(8,12):int(9,13);
  const roomKinds=sector===2?['gallery','rift','vault','nest']:['nest','gallery','vault','rift'];
  for(let n=0;n<400&&rooms.length<target;n++){
    const room={x:int(4,31),y:int(4,22),rx:int(2,5),ry:int(2,4)};
    if(sector>1){
      room.kind=roomKinds[(rooms.length-1)%roomKinds.length];
      if(room.kind==='gallery'){room.rx=Math.max(4,room.rx);room.ry=2;}
      if(room.kind==='rift'){room.rx=2;room.ry=4;}
      if(room.kind==='vault'){room.rx=5;room.ry=3;}
      if(room.kind==='nest'){room.rx=3;room.ry=4;}
    }
    if(rooms.every(r=>distance(r,room)>=(r===rooms[0]?9:6)))rooms.push(room);
  }
  function carve(x,y){
    if(x>0&&x<35&&y>0&&y<27)grid[y][x]='.';
  }
  // Grow uneven but connected chambers from contiguous horizontal slices.
  for(const {x,y,rx,ry} of rooms){
    for(let j=-ry;j<=ry;j++){
      const radius=rx*Math.sqrt(1-j*j/(ry+.35)**2);
      for(let i=-Math.floor(radius+rand()*.65);i<=radius+.3;i++)carve(x+i,y+j);
    }
  }
  function passage(a,b){
    let {x,y}=a;
    const wide=rand()<.52;
    let horizontal=rand()<.5;
    while(x!==b.x||y!==b.y){
      if(rand()<.24)horizontal=!horizontal;
      if(x!==b.x&&(horizontal||y===b.y))x+=Math.sign(b.x-x);
      else y+=Math.sign(b.y-y);
      carve(x,y);
      if(wide||rand()<.22)carve(x+1,y);
      if(wide&&rand()<.42)carve(x,y-1);
    }
  }
  // Randomised Prim tree, then occasional loops and blind exploration spurs.
  const reached=[rooms[0]],pending=rooms.slice(1);
  while(pending.length){
    let cost=Infinity,pair;
    for(const a of reached)for(const b of pending){
      const d=distance(a,b)*(1+rand()*.35);
      if(d<cost){cost=d;pair=[a,b];}
    }
    passage(...pair);
    reached.push(pair[1]);pending.splice(pending.indexOf(pair[1]),1);
  }
  for(const room of rooms.slice(1)){
    if(rand()<.2)passage(room,rooms[int(1,rooms.length-1)]);
    const x=Math.min(34,Math.max(1,room.x+int(-8,8)));
    const y=Math.min(25,Math.max(1,room.y+int(-7,7)));
    passage(room,{x,y});
  }
  // Keep the landing, neighbouring spawn slots and escape lane clear.
  const entry=rooms[0];
  const exitRow=grid.findLastIndex(row=>row[entry.x]!== '#');
  for(let j=entry.y;j<=exitRow;j++)for(let i=-1;i<=1;i++)carve(entry.x+i,j);
  rooms.forEach(({x,y,kind},i)=>{
    if(i===0)return;
    grid[y+1][x+1]='c';
    if(i>1&&(i===2||rand()<.42))grid[y][x]='h';
    if(i>1&&rand()<.4)grid[y-1][x-1]='c';
    if(sector>1&&i>1){
      if(kind==='rift'&&grid[y][x+1]==='.')grid[y][x+1]='h';
      if(kind==='vault'&&grid[y-1][x+2]==='.')grid[y-1][x+2]='c';
      if(sector===3&&kind==='nest'&&grid[y+2][x-1]==='.')grid[y+2][x-1]='h';
    }
  });
  return {grid,rooms};
}
