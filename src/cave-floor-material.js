// Continuous fine-grained rock, sampled in world coordinates and baked into
// the existing cave texture. No additional prop, mesh or per-frame effect.
const N=256,PITCH=8,CELLS=N/PITCH;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function hash(x,y,seed){
  let n=Math.imul(x+0x9e37,0x1f123bb5)^Math.imul(y+0x6a09,0x45d9f3b)^seed;
  n=Math.imul(n^(n>>>16),0x45d9f3b);return ((n^(n>>>16))>>>0)/4294967295;
}
export function caveStoneDetailTile(seed){
  const data=new Float32Array(N*N);
  const site=(a,b)=>{const x=a&(CELLS-1),y=b&(CELLS-1);return {x:a+.15+hash(x,y,seed)*.7,y:b+.15+hash(x,y,seed+7)*.7,tone:(hash(x,y,seed+13)-.5)*7,tilt:hash(x,y,seed+19)-.5};};
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){
    const u=x/PITCH,v=y/PITCH,a=Math.floor(u),b=Math.floor(v);let nearest=Infinity,next=Infinity,p;
    for(let j=b-1;j<=b+1;j++)for(let i=a-1;i<=a+1;i++){
      const s=site(i,j),dx=u-s.x,dy=v-s.y,d=dx*dx+dy*dy;
      if(d<nearest){next=nearest;nearest=d;p=s;}else if(d<next)next=d;
    }
    const gap=Math.sqrt(next)-Math.sqrt(nearest),dx=u-p.x,dy=v-p.y;
    // Low-amplitude broken crystal microfacets, not drawn pebbles or tiles.
    const grain=(hash(x,y,seed+29)-.5)*4.2;
    const edge=gap<.055?-2.4:gap<.13&&dx+dy<0?2:0;
    const face=p.tone+dx*p.tilt*4-dy*2.7;
    data[y*N+x]=clamp(face+edge+grain,-8,8);
  }
  return data;
}
export function caveStoneValue(tile,x,y,unit=1.6){
  // The field lives on the ground, independent of the screen and camera yaw.
  const i=Math.floor(x/unit)&255,j=Math.floor(y/unit)&255;
  const a=tile[j*N+i],b=tile[((j+67)&255)*N+((i+113)&255)];
  return a*.82+b*.18;
}
export function applyCaveStoneMaterial(data,width,height,{layout,seed,x0,y0,step,c,s,tilt}){
  const {grid,relief}=layout,cols=grid[0].length,rows=grid.length,tile=caveStoneDetailTile(seed);
  const stride=32,sw=Math.ceil(relief.width/stride),sh=Math.ceil(relief.heightUnits/stride),rough=new Float32Array(sw*sh);
  for(let j=0;j<sh;j++)for(let i=0;i<sw;i++){
    const x=(i+.5)*stride,y=(j+.5)*stride,dx=relief.height(x+16,y)-relief.height(x-16,y),dy=relief.height(x,y+16)-relief.height(x,y-16);
    rough[j*sw+i]=.88+.34*clamp(Math.hypot(dx,dy)/9,0,1);
  }
  for(let j=0;j<height;j++){
    const py=(y0+(j+.5)*step)/tilt;
    let x=(x0+.5*step)*c+py*s,y=py*c-(x0+.5*step)*s;
    for(let i=0;i<width;i++,x+=step*c,y-=step*s){
      const gx=Math.floor(x/64),gy=Math.floor(y/64);
      if(gx<0||gy<0||gx>=cols||gy>=rows||grid[gy][gx]==='#')continue;
      const u=Math.min(sw-1,Math.floor(x/stride)),v=Math.min(sh-1,Math.floor(y/stride));
      const shade=caveStoneValue(tile,x,y,step)*rough[v*sw+u],k=(j*width+i)*4;
      data[k]+=shade;data[k+1]+=shade;data[k+2]+=shade;
    }
  }
}

// Surface-like scoria fragments, rasterized into the existing floor material.
// The dark outline and lit facet inherit the underlying local stone shade.
export function bakeCaveStoneChips(data,width,height,{layout,seed,x0,y0,step,c,s,tilt}){
  const {grid,relief}=layout,cols=grid[0].length,rows=grid.length;
  const open=(x,y)=>grid[Math.floor(y/64)]?.[Math.floor(x/64)]==='.';
  const inside=(x,y,poly)=>{
    let hit=false;
    for(let i=0,j=poly.length-1;i<poly.length;j=i++){
      const a=poly[i],b=poly[j];
      if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])hit=!hit;
    }
    return hit;
  };
  const pitch=28;
  let count=0;
  for(let j=0;j<Math.ceil(relief.heightUnits/pitch);j++)for(let i=0;i<Math.ceil(relief.width/pitch);i++){
    const rnd=k=>hash(i,j,seed+1009+k*31);
    const x=(i+.18+rnd(1)*.64)*pitch,y=(j+.18+rnd(2)*.64)*pitch;
    if(!open(x,y))continue;
    const gx=(relief.height(x+12,y)-relief.height(x-12,y))/24,gy=(relief.height(x,y+12)-relief.height(x,y-12))/24;
    const grade=Math.hypot(gx,gy),prob=.17+.27*clamp((grade-.035)/.25,0,1);
    if(rnd(3)>prob)continue;
    const w=2.8+rnd(4)*3.2,h=2+rnd(5)*2.1,angle=rnd(6)*Math.PI*2;
    const ca=Math.cos(angle),sa=Math.sin(angle),sx=(x*c-y*s-x0)/step,sy=((x*s+y*c)*tilt-y0)/step,r=Math.ceil((w+h+2)/step);
    const shell=[[-1,.25],[-.42,-.8],[.48,-1],[1,.15],[.16,.83],[-.63,.69]];
    const face=[[-.70,.03],[-.42,-.8],[.48,-1],[.70,-.16],[.09,.32]];
    if(![[w+1,0],[-w-1,0],[0,w+1],[0,-w-1]].every(([dx,dy])=>open(x+dx,y+dy)))continue;
    count++;
    for(let py=Math.max(0,Math.floor(sy-r));py<Math.min(height,Math.ceil(sy+r));py++)
      for(let px=Math.max(0,Math.floor(sx-r));px<Math.min(width,Math.ceil(sx+r));px++){
        const du=(px+.5-sx)*step,dv=(py+.5-sy)*step/tilt;
        const dx=du*c+dv*s,dy=dv*c-du*s;
        const u=(dx*ca+dy*sa)/w,v=(dy*ca-dx*sa)/h;
        if(!open(x+dx,y+dy))continue;
        let shade=0;
        if(inside(u-.07,v-.18,shell))shade=-10;
        if(inside(u,v,shell))shade=-13;
        if(inside(u,v,face))shade=10+rnd(7)*6;
        if(shade){const k=(py*width+px)*4;data[k]+=shade;data[k+1]+=shade;data[k+2]+=shade;}
      }
  }
  return count;
}
