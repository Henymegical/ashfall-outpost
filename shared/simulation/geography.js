export const GENERATOR_VERSION=1;
// The inhabited basin is stable across existing saves. A deterministic
// frontier extends only east and south; existing resource IDs never change.
export const INNER_WIDTH=2240,INNER_HEIGHT=1920;
export const FIRST_FRONTIER_WIDTH=3520,FIRST_FRONTIER_HEIGHT=3200;
export const FRONTIER_WIDTH=5120,FRONTIER_HEIGHT=4480;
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
  const outerOres=ores.filter(p=>isOuterFrontier(p.x,p.y)),props=ores.filter(p=>!isOuterFrontier(p.x,p.y));
  const occupied=[...ores,mouth,{x:entry.x-36,y:entry.y-10,w:72,h:44}];
  function place(x,y,w,kind,frontier=false){
    const h=Math.round(w*.77);
    if(frontier==='outer'){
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
    for(const site of frontier.sites.filter(s=>!s.outer)){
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
  }
  return props;
}
