export const GENERATOR_VERSION=1;
// The inhabited basin is stable across existing saves. A deterministic
// frontier extends only east and south; existing resource IDs never change.
export const INNER_WIDTH=2240,INNER_HEIGHT=1920;
export const FIRST_FRONTIER_WIDTH=3520,FIRST_FRONTIER_HEIGHT=3200;
export const FRONTIER_WIDTH=5120,FRONTIER_HEIGHT=4480;
// The previous ring is the fixed save-compatible inhabited continent. New
// coordinate-addressed outer sectors extend it without rerolling old props.
export const EXTENDED_WIDTH=16384,EXTENDED_HEIGHT=16384;
// The 16k continent is an immutable compatibility island. Beyond it terrain
// and resource-bearing natural chunks are addressable on demand across a
// 65k continent, without generating a giant vertex or prop array.
export const CONTINENT_WIDTH=65536,CONTINENT_HEIGHT=65536,REMOTE_CHUNK=1024;
export const isRemoteFrontier=(x,y)=>x>=EXTENDED_WIDTH||y>=EXTENDED_HEIGHT;
export const REMOTE_FAMILIES=['basalt','grove','shard','marsh','spire','basin'];
export const remoteHabitat=(seed,cx,cy)=>REMOTE_FAMILIES[mixSeed(seed^Math.imul(cx+1,0x6ab8f3cd)^Math.imul(cy+1,0x27d4eb2d))%REMOTE_FAMILIES.length];
export function remoteGeography(seed){
 const sites=[],deposits=[];
 for(let row=0;row<Math.ceil(CONTINENT_HEIGHT/2560);row++)for(let col=0;col<Math.ceil(CONTINENT_WIDTH/2560);col++){
  const ax=col*2560+1280,ay=row*2560+1280;if(ax>CONTINENT_WIDTH-400||ay>CONTINENT_HEIGHT-400||ax<EXTENDED_WIDTH+900&&ay<EXTENDED_HEIGHT+900)continue;
  const r=randomSource(mixSeed(seed^Math.imul(col+1,0x1ac32411)^Math.imul(row+1,0x3fc5b41d)));
  if(r()<.18)continue;
  const kind=REMOTE_FAMILIES[Math.floor(r()*REMOTE_FAMILIES.length)],x=ax+Math.floor((r()-.5)*16)*32,y=ay+Math.floor((r()-.5)*16)*32,radius=kind==='marsh'?380:kind==='grove'?350:300;
  sites.push({id:`remote:${col}:${row}`,kind,x,y,radius,far:true,remote:true});
  if(['basalt','shard','spire','basin'].includes(kind))deposits.push({kind:'deposit',x:Math.floor(x/32)*32-32,y:Math.floor(y/32)*32-32,w:128,h:128,far:true,remote:true,mineral:({basalt:'hematite',shard:'crystal',spire:'cuprite',basin:'ore'})[kind]});
 }
 // Additional mundane regolith seams do not require a distant landmark or
 // quest. Stable coordinates and flat pads are generated independently.
 for(let cy=0;cy<CONTINENT_HEIGHT/REMOTE_CHUNK;cy++)for(let cx=0;cx<CONTINENT_WIDTH/REMOTE_CHUNK;cx++){
  if(cx<EXTENDED_WIDTH/REMOTE_CHUNK&&cy<EXTENDED_HEIGHT/REMOTE_CHUNK)continue;
  const r=randomSource(mixSeed(seed^Math.imul(cx+1,0x3b81f92b)^Math.imul(cy+1,0x5ca7d819)));
  if(r()<.84)continue;
  const x=cx*REMOTE_CHUNK+Math.floor((128+r()*640)/32)*32,y=cy*REMOTE_CHUNK+Math.floor((128+r()*640)/32)*32,w=r()<.5?96:128;
  if(x<EXTENDED_WIDTH+544&&y<EXTENDED_HEIGHT+544)continue;
  if(deposits.some(d=>Math.hypot(d.x-x,d.y-y)<640))continue;
  deposits.push({kind:'deposit',x,y,w,h:w,far:true,remote:true});
 }
 return {sites,deposits};
}

export const isFarFrontier=(x,y)=>x>=FRONTIER_WIDTH||y>=FRONTIER_HEIGHT;
export const FAR_SECTOR=1280;
export const isOuterFrontier=(x,y)=>x>=FIRST_FRONTIER_WIDTH||y>=FIRST_FRONTIER_HEIGHT;
export const isFrontier=(x,y)=>x>=INNER_WIDTH||y>=INNER_HEIGHT;
export function frontierGeography(seed){
  const r=randomSource(mixSeed(seed^0x59cef761)),regions=[],sites=[],deposits=[];
  const families=['grove','basalt','shard','basin','grove','shard'];
  const anchors=[[2736,528],[3056,1248],[2736,2368],[1152,2560],[448,2624],[3008,2848]];
  for(const [i,[ax,ay]] of anchors.entries()){
    const kind=families[i],x=ax+Math.floor((r()-.5)*5)*32,y=ay+Math.floor((r()-.5)*5)*32;
    const z=kind==='basin'?-56:kind==='basalt'?72:kind==='shard'?56:24;
    regions.push({name:kind,x0:x-160,y0:y-128,x1:x+160,y1:y+128,z,ramp:240,corner:90,warp:28});
    const radius=kind==='grove'?185:150;
    sites.push({id:`frontier:${i}`,kind,x,y,radius});
    if(kind==='shard'||kind==='basalt')deposits.push({kind:'deposit',x:Math.floor(x/32)*32-32,y:Math.floor(y/32)*32-32,w:96,h:96});
  }
  // Independent outer ring. Keep the original six sites, RNG sequence and
  // coordinates byte-for-byte; the old world remains the explored inner ring.
  const outer=randomSource(mixSeed(seed^0xa4a1f903));
  const newSites=[['spire',4096,576],['grove',4640,1280],['basalt',4160,2240],['marsh',4480,3712],['spire',2688,3840],['marsh',736,3840]];
  for(const [i,[kind,ax,ay]] of newSites.entries()){
    const x=ax+Math.floor((outer()-.5)*5)*32,y=ay+Math.floor((outer()-.5)*5)*32,z=kind==='marsh'?-60:kind==='basalt'?72:kind==='spire'?80:32;
    regions.push({name:kind,x0:x-176,y0:y-144,x1:x+176,y1:y+144,z,ramp:240,corner:90,warp:33,outer:true});
    sites.push({id:`frontier:${i+6}`,kind,x,y,radius:kind==='marsh'?215:185,outer:true});
    if(kind==='spire'||kind==='basalt')deposits.push({kind:'deposit',x:Math.floor(x/32)*32-32,y:Math.floor(y/32)*32-32,w:96,h:96,outer:true});
  }
  return {regions,sites,deposits};
}
// Distant landmark identity derives from its grid sector, never array order.
// The outer area between landmarks is continuous relief with natural deposits.
export function extendedGeography(seed){
 const sites=[],deposits=[],families=['basalt','grove','shard','marsh','spire','basin'];
 for(let row=0;row<Math.ceil(EXTENDED_HEIGHT/2560);row++)for(let col=0;col<Math.ceil(EXTENDED_WIDTH/2560);col++){
  const ax=col*2560+1280,ay=row*2560+1280;
  if(ax>EXTENDED_WIDTH-400||ay>EXTENDED_HEIGHT-400||ax<FRONTIER_WIDTH+1280&&ay<FRONTIER_HEIGHT+1280)continue;
  const r=randomSource(mixSeed(seed^Math.imul(col+1,0x6ab8f3cd)^Math.imul(row+1,0x27d4eb2d)));
  if(r()<.24)continue;
  const kind=families[Math.floor(r()*families.length)],x=ax+Math.floor((r()-.5)*16)*32,y=ay+Math.floor((r()-.5)*16)*32,radius=kind==='marsh'?320:kind==='grove'?300:255;
  sites.push({id:`far:${col}:${row}`,kind,x,y,radius,far:true});
  if(kind==='basalt'||kind==='shard'||kind==='spire'||kind==='basin')deposits.push({kind:'deposit',x:Math.floor(x/32)*32-32,y:Math.floor(y/32)*32-32,w:128,h:128,far:true});
 }
 return {sites,deposits};
}
export function randomSource(seed) {
  let state=seed;
  return ()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
}
export function mixSeed(seed){
  let x=Math.imul(seed^(seed>>>16),0x7feb352d);
  x=Math.imul(x^(x>>>15),0x846ca68b);
  return (x^(x>>>16))>>>0;
}
export function geography(seed){
  const random=randomSource(mixSeed(seed^0x91ab26d3));
  const int=(min,max)=>min+Math.floor(random()*(max-min+1));
  const entry={x:int(16,23)*32,y:int(19,40)*32};
  const mouth={x:entry.x-32,y:entry.y-64,w:64,h:32,kind:'cave'};
  const regions=[],deposits=[];
  const add=(name,x,y,w,h,z,ramp=224,warp=34)=>{
    regions.push({name,x0:x-w,y0:y-h,x1:x+w,y1:y+h,z,ramp,corner:Math.min(w,h)*.69,warp});
  };
  // Wide shelves separated by a flat inhabited basin. Reverse the drainage
  // between worlds and grow satellite ridges along each shelf's long axis.
  const reverse=random()<.5;
  for(const [i,[col,row]] of [[9,9],[34,7],[59,10],[11,50],[34,53],[60,49],[61,30]].entries()){
    const x=(col+int(-3,3))*32,y=(row+int(-3,3))*32;
    const z=((i%3===0)!==reverse)?-int(4,8)*8:int(4,11)*8;
    const w=int(4,8)*32,h=int(4,6)*32;
    add(z>0?'Базальтовое плато':'Пепельная котловина',x,y,w,h,z,256,int(18,48));
    if(i===0||i===2||i===3||i===5)deposits.push({kind:'deposit',x:x-32,y:y-32,w:96,h:96});
    for(let n=int(1,3);n>0;n--){
      const a=random()*Math.PI*2;
      add('Отрог',x+Math.cos(a)*w*1.35,y+Math.sin(a)*h*1.35,int(2,5)*32,int(2,4)*32,z*.6,192);
    }
  }
  add('Разлом',entry.x,entry.y-32,62,54,-44,160,12);
  return {seed,entry,mouth,regions,deposits,frontier:frontierGeography(seed)};
}

export function populate(terrain,ores,resources){
  const {seed,entry,mouth}=terrain,r=randomSource(mixSeed(seed^0x71ae019d));
  const farOres=ores.filter(p=>isFarFrontier(p.x,p.y)),outerOres=ores.filter(p=>isOuterFrontier(p.x,p.y)&&!isFarFrontier(p.x,p.y)),props=ores.filter(p=>!isOuterFrontier(p.x,p.y));
  const occupied=[...ores,mouth,{x:entry.x-36,y:entry.y-10,w:72,h:44}];
  function place(x,y,w,kind,frontier=false){
    const h=Math.round(w*.77);
    if(frontier==='far'){
      if(!isFarFrontier(x,y)||x<40||y<40||x+w>Math.min(terrain.width,EXTENDED_WIDTH)-40||y+h>Math.min(terrain.height,EXTENDED_HEIGHT)-40)return;
      if(x<FRONTIER_WIDTH+64&&y<FRONTIER_HEIGHT+64)return;
    }else if(frontier==='outer'){
      if((x<FIRST_FRONTIER_WIDTH+40&&y<FIRST_FRONTIER_HEIGHT+40)||x<40||y<40||x+w>FRONTIER_WIDTH-40||y+h>FRONTIER_HEIGHT-40)return;
    }else if(frontier){
      if(!isFrontier(x,y)||x<40||y<40||x+w>FIRST_FRONTIER_WIDTH-40||y+h>FIRST_FRONTIER_HEIGHT-40)return;
      // Keep old edge coordinates and smooth routes between biomes clear.
      if(x<INNER_WIDTH+40&&y<INNER_HEIGHT+40)return;
    }else if(x<40||y<40||x+w>2200||y+h>1880)return;
    if(occupied.some(o=>x<o.x+o.w+32&&x+w+32>o.x&&y<o.y+o.h+32&&y+h+32>o.y))return;
    const p={x,y,w,h,kind,hp:resources[kind].hp};
    props.push(p);occupied.push(p);
  }
  place(927,1050,34,'tree');place(1184,1184,36,'rock');place(1344,890,30,'crystal');
  // Reserve the entire line of approach to the fissure and the wave spawns.
  const dx=entry.x-1120,dy=entry.y-1010;
  for(let n=0;n<100;n++){
    const cx=r()*2240,cy=r()*1920;
    const dry=Math.sin(cx/200+seed%37)+Math.cos(cy/175+seed%41);
    const family=n<5?'crystal':dry>.15?'rock':'tree';
    const axis=r()*Math.PI,reach=80+r()*190;
    for(let i=0;i<12;i++){
      const d=(r()-.5)*reach,x=Math.round(cx+d*Math.cos(axis)+(r()-.5)*112),
        y=Math.round(cy+d*Math.sin(axis)+(r()-.5)*112);
      if(x>800&&x<1540&&y>650&&y<1360)continue;
      const t=Math.max(0,Math.min(1,((x-1120)*dx+(y-1010)*dy)/(dx*dx+dy*dy)));
      if(Math.hypot(x-1120-t*dx,y-1010-t*dy)<90)continue;
      place(x,y,24+Math.floor(r()*8)*4,r()<.81?family:r()<.25?'crystal':'rock');
    }
  }
  // Independent random stream: base resources stay exactly where they were.
  const frontier=terrain.frontier;
  if(frontier){
    const random=randomSource(mixSeed(seed^0xf7318a3d));
    for(const site of frontier.sites.filter(s=>!s.outer&&!s.far)){
      const preferred=site.kind==='grove'?'tree':site.kind==='shard'?'crystal':'rock';
      for(let i=0;i<42;i++){
        const a=random()*Math.PI*2,d=Math.sqrt(random())*site.radius;
        const x=Math.round(site.x+Math.cos(a)*d),y=Math.round(site.y+Math.sin(a)*d);
        place(x,y,28+Math.floor(random()*7)*4,random()<.80?preferred:random()<.5?'tree':'rock',true);
      }
    }
    // Scattered small resource groups leave open lanes around large sites.
    for(let i=0;i<160;i++){
      const x=Math.round(random()*FIRST_FRONTIER_WIDTH),y=Math.round(random()*FIRST_FRONTIER_HEIGHT);
      place(x,y,24+Math.floor(random()*7)*4,random()<.48?'tree':random()<.7?'rock':'crystal',true);
    }
    props.push(...outerOres);
    const outer=randomSource(mixSeed(seed^0x519bf813));
    for(const site of frontier.sites.filter(s=>s.outer)){
      const preferred=site.kind==='grove'||site.kind==='marsh'?'tree':site.kind==='spire'?'crystal':'rock';
      for(let i=0;i<42;i++){
        const a=outer()*Math.PI*2,d=Math.sqrt(outer())*site.radius;
        place(Math.round(site.x+Math.cos(a)*d),Math.round(site.y+Math.sin(a)*d),28+Math.floor(outer()*7)*4,outer()<.82?preferred:outer()<.5?'tree':'rock','outer');
      }
    }
    // Sparse rock/plant groups across the new ring, with substantial open
    // travel corridors instead of covering the farther world in static clutter.
    for(let i=0;i<170;i++)place(Math.round(outer()*FRONTIER_WIDTH),Math.round(outer()*FRONTIER_HEIGHT),24+Math.floor(outer()*7)*4,outer()<.48?'tree':outer()<.7?'rock':'crystal','outer');
    props.push(...farOres);
    if(terrain.width>FRONTIER_WIDTH){
      // Independent, coordinate-addressed natural groups. Empty sectors remain
      // genuinely traversable. Existing sites and their RNG are not touched.
      for(let row=0;row<Math.ceil(Math.min(terrain.height,EXTENDED_HEIGHT)/FAR_SECTOR);row++)for(let col=0;col<Math.ceil(Math.min(terrain.width,EXTENDED_WIDTH)/FAR_SECTOR);col++){
        const left=col*FAR_SECTOR,top=row*FAR_SECTOR;
        if(left+FAR_SECTOR<=FRONTIER_WIDTH&&top+FAR_SECTOR<=FRONTIER_HEIGHT)continue;
        const rr=randomSource(mixSeed(seed^Math.imul(col+1,0x25a3fa91)^Math.imul(row+1,0x1746b2cf)));
        for(let cluster=0;cluster<3;cluster++){
          const cx=left+128+rr()*(FAR_SECTOR-256),cy=top+128+rr()*(FAR_SECTOR-256),family=rr()<.52?'rock':rr()<.8?'tree':'crystal';
          for(let n=0;n<6;n++){
            const a=rr()*Math.PI*2,d=rr()*155;
            place(Math.round(cx+Math.cos(a)*d),Math.round(cy+Math.sin(a)*d),28+Math.floor(rr()*7)*4,rr()<.84?family:'rock','far');
          }
        }
      }
      for(const site of frontier.sites.filter(s=>s.far&&!s.remote)){
        const rr=randomSource(mixSeed(seed^Math.imul(site.x,173)^Math.imul(site.y,191))),kind=site.kind==='grove'||site.kind==='marsh'?'tree':site.kind==='shard'||site.kind==='spire'?'crystal':'rock';
        for(let n=0;n<50;n++){const a=rr()*Math.PI*2,d=site.radius*Math.sqrt(rr());place(Math.round(site.x+Math.cos(a)*d),Math.round(site.y+Math.sin(a)*d),30+Math.floor(rr()*7)*4,rr()<.84?kind:'rock','far');}
      }
    }

  }
  return props;
}
