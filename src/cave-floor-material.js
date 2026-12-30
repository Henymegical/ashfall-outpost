// Continuous fine-grained rock, sampled in world coordinates and baked into
// the existing cave texture. No additional prop, mesh or per-frame effect.
const N=256,PITCH=8,CELLS=N/PITCH;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function hash(x,y,seed){
  let n=Math.imul(x+0x9e37,0x1f123bb5)^Math.imul(y+0x6a09,0x45d9f3b)^seed;
  n=Math.imul(n^(n>>>16),0x45d9f3b);return ((n^(n>>>16))>>>0)/4294967295;
}
const detailCache=new Map();
export function caveStoneDetailTile(seed){
  const cached=detailCache.get(seed);if(cached)return cached;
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
  detailCache.set(seed,data);if(detailCache.size>4)detailCache.delete(detailCache.keys().next().value);return data;
}
export function caveStoneValue(tile,x,y,unit=1.6){
  // The field lives on the ground, independent of the screen and camera yaw.
  const i=Math.floor(x/unit)&255,j=Math.floor(y/unit)&255;
  const a=tile[j*N+i],b=tile[((j+67)&255)*N+((i+113)&255)];
  return a*.82+b*.18;
}
// A short, grazing light ray from the actual cave relief. The shadow is
// attached to the ground in world space, not to the view or elevation tint.
export function caveSlopeShadowField(layout,step=16){
  const {relief,grid}=layout,w=Math.ceil(relief.width/step)+1,h=Math.ceil(relief.heightUnits/step)+1,values=new Float32Array(w*h);
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const x=i*step,y=j*step,z=relief.height(x,y);let horizon=0;
    if(grid[Math.floor(y/64)]?.[Math.floor(x/64)]==='#')continue;
    for(const d of [12,24,40,56,80,112]){
      const a=x-d*.78,b=y-d*.625;
      if(grid[Math.floor(b/64)]?.[Math.floor(a/64)]==='#')break;
      horizon=Math.max(horizon,relief.height(a,b)-z-d*.115);
    }
    const t=clamp(horizon/15,0,1);values[j*w+i]=t*t*(3-2*t);
  }
  return (x,y)=>{const a=clamp(x/step,0,w-1),b=clamp(y/step,0,h-1),i=Math.min(w-2,Math.floor(a)),j=Math.min(h-2,Math.floor(b)),u=a-i,v=b-j,k=j*w+i;
    return values[k]*(1-u)*(1-v)+values[k+1]*u*(1-v)+values[k+w]*(1-u)*v+values[k+w+1]*u*v;};
}

// A world-locked ordered dither between neighbouring tones, not random
// black dots. Each small cell chooses one of the two adjacent brightnesses.
const BAYER4=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
export const CAVE_SHADE_CELL=3.2;
export function caveShadeCellTone(value,i,j,step=8){
  const lo=Math.floor(value/step)*step,f=(value-lo)/step;
  return lo+(f>(BAYER4[(j&3)*4+(i&3)]+.5)/16?step:0);
}
// Interpolate gradual changes in material strength instead of switching the
// entire 32-unit square at a mesh boundary.
export function sampleCaveRough(field,w,h,x,y,stride=32){
  const a=clamp(x/stride-.5,0,w-1),b=clamp(y/stride-.5,0,h-1),i=Math.floor(a),j=Math.floor(b),u=a-i,v=b-j;
  const ii=Math.min(w-1,i+1),jj=Math.min(h-1,j+1);
  return field[j*w+i]*(1-u)*(1-v)+field[j*w+ii]*u*(1-v)+field[jj*w+i]*(1-u)*v+field[jj*w+ii]*u*v;
}
function cavePaletteCells({layout,basePixels,baseWidth,baseHeight,sampleStep,x0,y0,c,s,tilt,worldBounds},rough,sw,sh,shadowAt){
  if(!basePixels)return null;
  const {relief,grid}=layout,size=CAVE_SHADE_CELL,totalW=Math.ceil(relief.width/size),totalH=Math.ceil(relief.heightUnits/size);
  const xStart=worldBounds?clamp(Math.floor(worldBounds.left/size),0,totalW-1):0,yStart=worldBounds?clamp(Math.floor(worldBounds.top/size),0,totalH-1):0;
  const xEnd=worldBounds?clamp(Math.ceil(worldBounds.right/size)+1,xStart+1,totalW):totalW,yEnd=worldBounds?clamp(Math.ceil(worldBounds.bottom/size)+1,yStart+1,totalH):totalH;
  const w=xEnd-xStart,h=yEnd-yStart,cells=new Float32Array(w*h*4);
  for(let j=yStart;j<yEnd;j++)for(let i=xStart;i<xEnd;i++){
    const x=(i+.5)*size,y=(j+.5)*size;const tile=grid[Math.floor(y/64)]?.[Math.floor(x/64)];if(!tile||tile==='#')continue;
    const u=clamp((x*c-y*s-x0)/sampleStep-.5,0,baseWidth-1),v=clamp(((x*s+y*c)*tilt-y0)/sampleStep-.5,0,baseHeight-1);
    const a=Math.floor(u),b=Math.floor(v),fx=u-a,fy=v-b,aa=Math.min(baseWidth-1,a+1),bb=Math.min(baseHeight-1,b+1);
    const sample=k=>basePixels[(b*baseWidth+a)*4+k]*(1-fx)*(1-fy)+basePixels[(b*baseWidth+aa)*4+k]*fx*(1-fy)+basePixels[(bb*baseWidth+a)*4+k]*(1-fx)*fy+basePixels[(bb*baseWidth+aa)*4+k]*fx*fy;
    const shadow=shadowAt(x,y),r=sample(0)-shadow*5,g=sample(1)-shadow*5,blue=sample(2)-shadow*5;
    const tone=(r+g+blue)/3,shift=caveShadeCellTone(tone,i,j,6)-tone,k=((j-yStart)*w+i-xStart)*4;
    const grade=(sampleCaveRough(rough,sw,sh,x,y)-.88)/.53;
    const weight=clamp(Math.max((grade-.07)/.65,shadow*.56),0,.74);
    cells[k]=r+shift;cells[k+1]=g+shift;cells[k+2]=blue+shift;cells[k+3]=weight;
  }
  return {cells,w,h,size,xStart,yStart};
}

export function applyCaveStoneMaterial(data,width,height,material){
  const {layout,seed,step,c,s,tilt}=material,x0=material.patchX0??material.x0,y0=material.patchY0??material.y0;
  const {grid,relief}=layout,cols=grid[0].length,rows=grid.length,tile=caveStoneDetailTile(seed),shadowAt=caveSlopeShadowField(layout);
  const stride=32,sw=Math.ceil(relief.width/stride),sh=Math.ceil(relief.heightUnits/stride),rough=new Float32Array(sw*sh);
  for(let j=0;j<sh;j++)for(let i=0;i<sw;i++){
    const x=(i+.5)*stride,y=(j+.5)*stride,dx=relief.height(x+16,y)-relief.height(x-16,y),dy=relief.height(x,y+16)-relief.height(x,y-16);
    rough[j*sw+i]=.88+.53*clamp(Math.hypot(dx,dy)/9,0,1);
  }
  const palette=cavePaletteCells(material,rough,sw,sh,shadowAt);
  for(let j=0;j<height;j++){
    const py=(y0+(j+.5)*step)/tilt;
    let x=(x0+.5*step)*c+py*s,y=py*c-(x0+.5*step)*s;
    for(let i=0;i<width;i++,x+=step*c,y-=step*s){
      const gx=Math.floor(x/64),gy=Math.floor(y/64);
      if(gx<0||gy<0||gx>=cols||gy>=rows||grid[gy][gx]==='#')continue;
      const shadow=shadowAt(x,y),shade=caveStoneValue(tile,x,y,step)*sampleCaveRough(rough,sw,sh,x,y),k=(j*width+i)*4;
      if(palette){
        const {cells,w,h,size,xStart,yStart}=palette,ix=clamp(Math.floor(x/size)-xStart,0,w-1),iy=clamp(Math.floor(y/size)-yStart,0,h-1),p=(iy*w+ix)*4,a=cells[p+3];
        for(let q=0;q<3;q++)data[k+q]=(data[k+q]-shadow*5)*(1-a)+cells[p+q]*a+shade;
      }else{data[k]+=shade-shadow*5;data[k+1]+=shade-shadow*5;data[k+2]+=shade-shadow*5;}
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


// A world-space branching fissure. The same geometry guides the heated
// seams in the effect, so it remains registered to the texture during orbit.
export function ventFissure(vent){
  const angle=hash(Math.floor(vent.x/64),Math.floor(vent.y/64),12731)*Math.PI*2;
  const a=Math.cos(angle),b=Math.sin(angle);
  const point=([x,y,w])=>({x:vent.x+x*a-y*b,y:vent.y+x*b+y*a,w});
  const main=[[-27,-5,.7],[-18,-4,1.7],[-10,1,3.8],[-4,-3,6.3],[5,1,6.0],[12,-2,3.4],[19,4,1.8],[29,7,.6]].map(point);
  const branches=[[[ -10,1,2],[-16,11,1.2],[-22,16,.5]],[[5,1,2],[9,11,1.6],[15,17,.6]],[[12,-2,1.5],[21,-10,.9],[28,-11,.4]]].map(line=>line.map(point));
  return {main,branches};
}
const ease=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
function fissureDistance(x,y,lines){
  let best=Infinity,side=0,width=0;
  for(const line of lines)for(let i=1;i<line.length;i++){
    const a=line[i-1],b=line[i],dx=b.x-a.x,dy=b.y-a.y,len=dx*dx+dy*dy;
    const t=clamp(((x-a.x)*dx+(y-a.y)*dy)/len,0,1),u=x-a.x-t*dx,v=y-a.y-t*dy;
    const w=a.w+(b.w-a.w)*t,dist=Math.hypot(u,v)-w;
    if(dist<best){best=dist;side=(u*.65+v);width=w;}
  }return {distance:best,side,width};
}
export function bakeCaveVentFissures(data,width,height,{layout,seed,x0,y0,step,c,s,tilt}){
  const {grid}=layout;let count=0;
  for(let j=0;j<grid.length;j++)for(let i=0;i<grid[j].length;i++){
    if(grid[j][i]!=='h')continue;count++;
    const vent={x:i*64+32,y:j*64+32},f=ventFissure(vent),lines=[f.main,...f.branches];
    const sx=(vent.x*c-vent.y*s-x0)/step,sy=((vent.x*s+vent.y*c)*tilt-y0)/step,r=Math.ceil(49/step);
    for(let py=Math.max(0,Math.floor(sy-r));py<Math.min(height,Math.ceil(sy+r));py++)for(let px=Math.max(0,Math.floor(sx-r));px<Math.min(width,Math.ceil(sx+r));px++){
      const u=(px+.5-sx)*step,v=(py+.5-sy)*step/tilt,x=vent.x+u*c+v*s,y=vent.y+v*c-u*s;
      if(!grid[Math.floor(y/64)]?.[Math.floor(x/64)]||grid[Math.floor(y/64)][Math.floor(x/64)]==='#')continue;
      const wx=Math.floor(x/step),wy=Math.floor(y/step),grain=hash(wx,wy,seed+851),patch=hash(Math.floor(x/5),Math.floor(y/5),seed+332);
      const radius=Math.hypot(x-vent.x,y-vent.y),char=(1-ease((radius-10+(patch-.5)*8)/32))*(.55+grain*.45);
      const {distance:d,side,width:lip}=fissureDistance(x,y,lines);
      const k=(py*width+px)*4;
      // Mineral stain is a tint of the original rock, not an opaque decal.
      const tint=[13,-5,-11];for(let q=0;q<3;q++)data[k+q]+=char*tint[q];
      if(d<0){
        const recess=ease(-d/Math.max(1.2,lip*.6)),a=.59+.30*recess;
        for(let q=0;q<3;q++)data[k+q]=data[k+q]*(1-a)+[20+grain*7,16+grain*5,23+grain*7][q]*a;
      }else if(d<4.2&&lip>.8){
        const rim=(1-ease(d/4.2))*(.3+.7*patch)*(side<0?1:-.45);
        data[k]+=rim*22;data[k+1]+=rim*15;data[k+2]+=rim*10;
      }
    }
  }return count;
}
