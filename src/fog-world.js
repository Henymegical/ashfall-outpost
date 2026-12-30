import {annexVisible} from '../shared/simulation/cave-annexes.js';
import {caveExcavationMap} from './cave-excavation-visual.js';
import {basis} from '../shared/simulation/projection.js';
// Lightweight deterministic world-space mist banks, independent of camera yaw.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function rng(seed){let n=seed>>>0;return ()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);}
export function placeMistBanks({width,height,elevation,open=()=>true,seed=1,underground=false}){
  const rand=rng(seed^(underground?0x4ab3c1:0x151fca)),pitch=underground?192:296;
  const banks=[];
  for(let y=pitch*.5;y<height;y+=pitch)for(let x=pitch*.5;x<width;x+=pitch){
    let best=null;
    for(let i=0;i<7;i++){
      const a=clamp(x+(rand()-.5)*pitch*.78,40,width-40),b=clamp(y+(rand()-.5)*pitch*.78,40,height-40);
      if(!open(a,b,24))continue;
      const z=elevation(a,b),around=(elevation(a-60,b)+elevation(a+60,b)+elevation(a,b-60)+elevation(a,b+60))/4;
      const basin=clamp((around-z+9)/27,0,1),low=clamp((13-z)/64,0,1),score=low*.62+basin*.38+rand()*.16;
      if(!best||score>best.score)best={x:a,y:b,z,low,basin,score};
    }
    if(!best)continue;
    const density=clamp(.19+best.low*.53+best.basin*.28,0,1);
    if(rand()>.42+density*.53)continue;
    const size=underground?168+rand()*138:248+rand()*190;
    const drift=underground?11+rand()*10:23+rand()*18;
    // In a narrow cave cell the bank remains inside its open-space anchor.
    const safeDrift=open(best.x,best.y,drift+22)?drift:0;
    banks.push({x:best.x,y:best.y,z:best.z,density,width:size,height:size*(underground?.37:.34),
      drift:safeDrift,phase:rand()*Math.PI*2,speed:.00036+rand()*.00016,variant:Math.floor(rand()*3),
      lift:underground?8+rand()*6:12+rand()*10,heading:(underground?-.5:.28)+(rand()-.5)*.8});
  }
  // The number of drawables stays bounded as maps and player count grow.
  if(!underground&&width>2240){
    // Keep a fixed maximum but distribute banks over the frontier as well as
    // the original basin instead of truncating the map's southern half.
    const count=Math.min(56,banks.length);
    return Array.from({length:count},(_,i)=>banks[Math.floor(i*banks.length/count)]);
  }
  return banks.slice(0,underground?38:32);
}
// Each local bank is a pair of irregular, independently drifting wisps.
// This breaks up the large texture sheet while keeping draw calls bounded.
export function splitMistBank(bank,open=()=>true){
  return [-1,1].map((sign,i)=>{
    const angle=bank.heading??0,a=Math.cos(angle),b=Math.sin(angle);
    const along=sign*bank.width*.145,across=sign*bank.height*.22;
    const x=bank.x+along*a-across*b,y=bank.y+along*b+across*a;
    const drift=bank.drift*(i?.69:.58);
    const clear=open(x,y,drift+13),sx=clear?x:bank.x,sy=clear?y:bank.y;
    const width=bank.width*(i?.54:.43),height=bank.height*(i?.72:.48);
    // High wisps need space to float above the ground without spilling over
    // a cave wall. Low, tilted wisps can still occupy narrow passages.
    const airborne=Boolean(i&&open(sx,sy,width*.55+drift+12));
    return {...bank,x:sx,y:sy,width,height,airborne,
      drift:open(sx,sy,drift+13)?drift:0,phase:bank.phase+i*2.63,speed:bank.speed*(i?1.09:1.26),
      variant:(bank.variant+i)%3,lift:airborne?bank.lift+25:bank.lift*.78,
      heading:angle+sign*.17};
  });
}
export function mistBankAt(bank,time){
  const phase=time*bank.speed+bank.phase;
  return {x:bank.x+Math.sin(phase)*bank.drift,y:bank.y+Math.cos(phase*.74)*bank.drift*.56,
    rise:(bank.airborne?7:2.5)*Math.sin(phase*.63+bank.phase),breath:1+.09*Math.sin(phase*.67+bank.phase),alpha:(.42+bank.density*.48)*(.76+.24*Math.sin(phase*.83+bank.phase))};
}

// Project a genuine three-axis ellipsoid to the camera plane. Unlike a
// rotated texture card, its cross section never collapses edge-on. The
// anisotropic footprint and its angle still vary with camera yaw.
export function mistBankQuad(bank,yaw,breath=1){
  const {c,s,tilt}=basis(yaw),a=Math.cos(bank.heading??0),b=Math.sin(bank.heading??0);
  const length=bank.width*.5*breath;
  const breadth=Math.max(bank.height*.68,bank.width*.235)*(2-breath);
  const rise=Math.max(bank.height*.48,bank.width*(bank.airborne?.24:.13));
  // Project the three principal semi-axes of the cloud covariance.
  const ax=length*(a*c-b*s),ay=length*(a*s+b*c)*tilt;
  const bx=breadth*(-b*c-a*s),by=breadth*(-b*s+a*c)*tilt;
  const xx=ax*ax+bx*bx,xy=ax*ay+bx*by,yy=ay*ay+by*by+rise*rise;
  const d=Math.hypot(xx-yy,2*xy),major=Math.sqrt(Math.max(1,(xx+yy+d)/2));
  const minor=Math.max(major*(bank.airborne?.50:.44),Math.sqrt(Math.max(1,(xx+yy-d)/2)));
  let angle=.5*Math.atan2(2*xy,xx-yy),u=Math.cos(angle),v=Math.sin(angle);
  // Preserve texture orientation as the camera passes 90/180 degrees.
  if(u*ax+v*ay<0){u=-u;v=-v;}
  return [[0,0],[1,0],[0,1],[1,1]].map(([i,j])=>{
    const along=(i-.5)*2*major,across=(j-.5)*2*minor;
    return {x:along*u-across*v,y:along*v+across*u,u:i,v:j};
  });
}

// Hidden annexes already exist as collision floor behind their sealed rock.
// Neither their own bank nor one drifting into them may leak a silhouette
// into the rendered chamber until a genuine excavation reveals the room.
export function caveMistVisible(layout,anchor,point=anchor){
 return !layout||annexVisible(layout,anchor)&&annexVisible(layout,point);
}
// Fog and cave geometry must use the same materialized excavation map.
// 'd' is a buried deposit, not air; an ordinary '#' only becomes air once dug.
export function caveFogPolygons(layout,project,tile=64){
  const map=caveExcavationMap(layout),polygons=[];
  for(const [row,line] of map.entries())for(let col=0;col<line.length;col++){
    if(line[col]==='#')continue;
    const x=col*tile,y=row*tile,h=tile/2;
    polygons.push({row,col,points:[project(x,y),project(x+h,y),project(x+tile,y),project(x+tile,y+h),
      project(x+tile,y+tile),project(x+h,y+tile),project(x,y+tile),project(x,y+h)]});
  }
  return polygons;
}

// Large continents must not sample thousands of distant fog anchors during
// each surface entry. Each weather cell has an independent deterministic
// stream; revisiting it gives the same bank, phase and shape.
export function nearbyMistBanks({width,height,elevation,seed=1,position,radius,pitch=360,max=56}){
 if(!position)return [];
 const banks=[],reach=radius+pitch;
 for(let j=Math.max(0,Math.floor((position.y-reach)/pitch));j<Math.min(Math.ceil(height/pitch),Math.ceil((position.y+reach)/pitch));j++)
  for(let i=Math.max(0,Math.floor((position.x-reach)/pitch));i<Math.min(Math.ceil(width/pitch),Math.ceil((position.x+reach)/pitch));i++){
   const rand=rng(seed^Math.imul(i+1,0x1f123bb5)^Math.imul(j+1,0x45d9f3b)),cx=(i+.5)*pitch,cy=(j+.5)*pitch;
   let best=null;
   for(let n=0;n<5;n++){
    const x=clamp(cx+(rand()-.5)*pitch*.72,48,width-48),y=clamp(cy+(rand()-.5)*pitch*.72,48,height-48);
    const z=elevation(x,y),around=(elevation(x-60,y)+elevation(x+60,y)+elevation(x,y-60)+elevation(x,y+60))*.25;
    const basin=clamp((around-z+9)/27,0,1),low=clamp((13-z)/64,0,1),score=low*.62+basin*.38+rand()*.16;
    if(!best||score>best.score)best={x,y,z,low,basin,score};
   }
   const density=clamp(.19+best.low*.53+best.basin*.28,0,1);
   if(rand()>.36+density*.53)continue;
   const size=230+rand()*190,drift=23+rand()*18,distance=Math.hypot(best.x-position.x,best.y-position.y);
   if(distance>reach)continue;
   banks.push({id:`weather:${i}:${j}`,x:best.x,y:best.y,z:best.z,density,width:size,height:size*.34,drift,phase:rand()*Math.PI*2,speed:.00036+rand()*.00016,variant:Math.floor(rand()*3),lift:14+rand()*16,heading:.28+(rand()-.5)*.8,distance});
  }
 banks.sort((a,b)=>a.distance-b.distance||a.id.localeCompare(b.id));
 return banks.slice(0,max).map(({distance,...bank})=>bank);
}
