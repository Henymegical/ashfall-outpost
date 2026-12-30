import {applyCaveStoneMaterial,bakeCaveStoneChips} from './cave-floor-material.js';
import {groundMesh} from './ground-mesh.js';
import {basis,cameraSettings,footprint,project} from './projection.js';
import {PixelBrush,PIXEL_SIZE} from './pixel-brush.js';

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
function hash(x,y){
  let n=Math.imul(x+12345,0x1f123bb5)^Math.imul(y+67890,0x5f356495);
  n=Math.imul(n^(n>>>16),0x45d9f3b);n=Math.imul(n^(n>>>16),0x45d9f3b);
  return ((n^(n>>>16))>>>0)/4294967295;
}
function noise(x,y){
  const i=Math.floor(x),j=Math.floor(y),u=smooth(x-i),v=smooth(y-j);
  return lerp(lerp(hash(i,j),hash(i+1,j),u),lerp(hash(i,j+1),hash(i+1,j+1),u),v)-.5;
}
const rgb=(r,g,b)=>(clamp(Math.round(r),0,255)<<16)|(clamp(Math.round(g),0,255)<<8)|clamp(Math.round(b),0,255);
export const caveFloor=(map,x,y,tile=64)=>!!map[Math.floor(y/tile)]?.[Math.floor(x/tile)]&&map[Math.floor(y/tile)][Math.floor(x/tile)]!=='#';
const distToRect=(x,y,i,j,tile)=>Math.hypot(x-clamp(x,i*tile,(i+1)*tile),y-clamp(y,j*tile,(j+1)*tile));

// Sample an exact signed tile-boundary distance on a small subgrid, then interpolate
// it as material shading; the walkable grid itself never changes.
export function caveDistanceField(map,tile=64){
  const step=tile/4,pad=tile*3,w=map[0].length*4+25,h=map.length*4+25,field=new Float32Array(w*h);
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const x=i*step-pad,y=j*step-pad,open=caveFloor(map,x+.001,y+.001,tile),col=Math.floor(x/tile),row=Math.floor(y/tile);
    let distance=tile*3;
    for(let b=row-3;b<=row+3;b++)for(let a=col-3;a<=col+3;a++){
      if(caveFloor(map,(a+.5)*tile,(b+.5)*tile,tile)===open)continue;
      distance=Math.min(distance,distToRect(x,y,a,b,tile));
    }
    field[j*w+i]=open?distance:-distance;
  }
  return (x,y)=>{
    const u=(x+pad)/step,v=(y+pad)/step;
    const i=Math.floor(u),j=Math.floor(v);
    if(i<0||j<0||i+1>=w||j+1>=h)return -tile*3;
    return lerp(lerp(field[j*w+i],field[j*w+i+1],u-i),
      lerp(field[(j+1)*w+i],field[(j+1)*w+i+1],u-i),v-j);
  };
}
// A field of fractured basalt beyond the walkable lip. Each slab has an
// inclined face, chipped rim and dark joint. Sampling in world space keeps
// the strata registered to the cave even when entering from a different yaw.
function basaltField(width,height){
  const pitch=68,cols=Math.ceil(width/pitch)+20,rows=Math.ceil(height/39)+20;
  const sites=[];
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    sites.push({x:i+.12+hash(i,j)*.76,y:j+.12+hash(i+43,j-8)*.76,
      tone:hash(i-11,j+7)*9-4.5,tilt:hash(i+5,j+19)-.5});
  }
  return (x,y,fold,chip)=>{
    const u=x/pitch+9+fold*.72+chip*.17,v=y/39+9+fold*.65-chip*.14;
    if(u<1||v<1||u>=cols-1||v>=rows-1)return 0;
    let first=Infinity,second=Infinity,site;
    const k=Math.floor(u)+Math.floor(v)*cols;
    for(let row=k-cols;row<=k+cols;row+=cols)for(let i=row-1;i<=row+1;i++){
      const p=sites[i],dx=u-p.x,dy=v-p.y,d=dx*dx+dy*dy;
      if(d<first){second=first;first=d;site=p;}
      else if(d<second)second=d;
    }
    const gap=Math.sqrt(second)-Math.sqrt(first);
    const dx=u-site.x,dy=v-site.y;
    const plane=site.tone+dx*site.tilt*11-dy*5;
    const bevel=gap<.042?-9:gap<.13?(dx+dy<0?5:-4):0;
    return plane*.84+bevel*(.34+.66*smooth(.45+chip*2+fold));
  };
}

// Cache the directional shade of the exact 32-unit surface triangles.
// A facet only becomes visible on a genuine slope; level ground never
// gains a decorative checkerboard or artificial elevation line.
export function caveSlopeFacets(relief,step=32){
  const cols=Math.ceil(relief.width/step),rows=Math.ceil(relief.heightUnits/step),values=new Float32Array(cols*rows*2);
  const shade=(dx,dy)=>{
    const grade=Math.hypot(dx,dy),weight=smooth((grade-.035)/.14);
    return weight*clamp((dx*.75+dy)*38,-10,10);
  };
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    const x=i*step,y=j*step,a=relief.height(x,y),b=relief.height(x+step,y),c=relief.height(x+step,y+step),d=relief.height(x,y+step),k=(j*cols+i)*2;
    values[k]=shade((b-a)/step,(c-b)/step);
    values[k+1]=shade((c-d)/step,(d-a)/step);
  }
  return (x,y)=>{const u=x/step,v=y/step,i=Math.floor(u),j=Math.floor(v);if(i<0||j<0||i>=cols||j>=rows)return 0;return values[(j*cols+i)*2+Number(u-i<=v-j)];};
}

export function paintCaveMaterial(scene,map,tile){
  const height=scene.layout.relief.height;
  const corners=footprint(0,0,map[0].length*tile,map.length*tile);
  const x0=Math.floor(Math.min(...corners.map(p=>p.x)))-850,y0=Math.floor(Math.min(...corners.map(p=>p.y)))-700;
  const x1=Math.ceil(Math.max(...corners.map(p=>p.x)))+850,y1=Math.ceil(Math.max(...corners.map(p=>p.y)))+700;
  // Same texel scale as the surface sprite material. Bake the expensive
  // broad lighting at a lower resolution, then paint crisp mineral details
  // on the final 1.6-world-unit canvas. One texture and one mesh at runtime.
  const step=PIXEL_SIZE,sampleStep=3.2,w=Math.ceil((x1-x0)/step),h=Math.ceil((y1-y0)/step);
  const bw=Math.ceil((x1-x0)/sampleStep),bh=Math.ceil((y1-y0)/sampleStep);
  let seed=0;for(const row of map)for(const ch of row)seed=(Math.imul(seed,31)+ch.charCodeAt(0))|0;
  const key='ash-cave-material-v15-'+scene.sys.settings.key+'-'+seed+'-'+cameraSettings.yaw;
  if(!scene.textures.exists(key)){
    const tex=scene.textures.createCanvas(key,w,h),ctx=tex.context;
    const low=document.createElement('canvas');low.width=bw;low.height=bh;
    const base=low.getContext('2d'),img=base.createImageData(bw,bh),pixels=img.data,distance=caveDistanceField(map,tile);
    const basalt=basaltField(map[0].length*tile,map.length*tile);
    const facet=caveSlopeFacets(scene.layout.relief);
    const {c:cos,s}=basis(),sin=-s,sqrt2=Math.SQRT2;
    for(let j=0;j<bh;j++){
      const sy=y0+(j+.5)*sampleStep,gy=sy*sqrt2;
      for(let i=0;i<bw;i++){
        const sx=x0+(i+.5)*sampleStep,x=sx*cos-gy*sin,y=sx*sin+gy*cos;
        const open=caveFloor(map,x,y,tile),d=Math.abs(distance(x,y));
        const macro=noise(x/132,y/119),stone=noise(x/35+13,y/30-9),grain=hash(i,j)-.5;
        const z=height(x,y),cool=1-smooth((z+24)/46);
        let r,g,b;
        if(open){
          // Clear walkable floor: broad height shading, a narrow foot shadow,
          // and continuous natural mineral texture.
          const wallShadow=1-smooth(d/29);
          const dx=height(x+20,y)-height(x-20,y),dy=height(x,y+20)-height(x,y-20);
          const around=(height(x+32,y)+height(x-32,y)+height(x,y+32)+height(x,y-32))*.25;
          const light=clamp(dx*1.35+dy*1.8,-23,24)*.82+facet(x,y)*.8+clamp((z-around)*2,-8,8)+z*.43;
          const grit=stone>.13&&macro>-.08?(grain>.45?9:grain<-.46?-5:0):0;
          // Small broken outcrops following actual elevation, visible only
          // on slopes: not a grid or a repeating contour-map overlay.
          const slope=Math.hypot(dx,dy)/40;
          const level=(z+macro*2.7)/13,step=level-Math.floor(level);
          const chips=smooth((slope-.085)/.17)*smooth((stone+.14)/.21);
          const stratum=chips*(step<.075?-6:step<.16?3:0);
          const texture=macro*7+stone*6+grain*5+grit+stratum;
          const tone=texture+light-wallShadow*14;
          const seams=(Math.abs(Math.sin((x+y*.52)/27+macro*4))<.042&&stone>.06)?-5:0;
          r=67-cool*10+tone+seams;g=59+cool*8+tone+seams;b=69+cool*5+tone+seams;
        }else{
          // Outside is the solid, unwalkable shell, not a second floor.
          // Only the fractured shoulders nearest the cliff rim catch light.
          // Texture disappears into the solid mass instead of tiling the void.
          const near=1-smooth((d-12+macro*25)/105);
          const edge=Math.min(x,y,map[0].length*tile-x,map.length*tile-y);
          const fade=smooth((edge+356)/260);
          const rock=near>0?basalt(x,y,macro,stone):0;
          const pressure=1-smooth((d-24+macro*20)/48);
          const tone=near*(macro*4+stone*3+grain*2+rock*.54);
          r=16+fade*(near*11+pressure*3+tone);
          g=15+fade*(near*10+pressure*3+tone);
          b=24+fade*(near*12+pressure*3+tone);
        }
        const k=(j*bw+i)*4;
        pixels[k]=r;pixels[k+1]=g;pixels[k+2]=b;pixels[k+3]=255;
      }
    }
    base.putImageData(img,0,0);
    ctx.imageSmoothingEnabled=true;
    ctx.drawImage(low,0,0,bw*sampleStep/step,bh*sampleStep/step);
    ctx.imageSmoothingEnabled=false;
    const fine=ctx.getImageData(0,0,w,h);
    const material={layout:scene.layout,seed,x0,y0,step,...basis()};
    applyCaveStoneMaterial(fine.data,w,h,material);
    bakeCaveStoneChips(fine.data,w,h,material);
    ctx.putImageData(fine,0,0);
    tex.refresh();tex.setFilter(1);
  }
  const image=scene.add.image(x0,y0,key).setOrigin(0).setScale(step).setDepth(-12);
  image.once('destroy',()=>{if(scene.textures.exists(key))scene.textures.remove(key);});
  return groundMesh(image,map[0].length*tile,map.length*tile,scene.layout.relief);
}

// Every exposed tile edge belongs to a continuous oriented contour. At a
// corner, both neighbouring edges share the *same* bevel and cap vertices.
const contours=new WeakMap();
// Each layout owns one world-space mesh. Only the screen coordinates are mutable.
export function caveWallContours(map,tile=64,relief){
  let mesh=contours.get(map);
  if(!mesh||mesh.tile!==tile||mesh.relief!==relief){
    const points=[];
    mesh={tile,relief,points,loops:buildContours(map,tile,relief,points)};
    contours.set(map,mesh);
  }
  const {c,s,tilt}=basis();
  for(const p of mesh.points){
    p.x=p.wx*c-p.wy*s;
    p.y=(p.wx*s+p.wy*c)*tilt-p.z;
  }
  for(const loop of mesh.loops)for(const e of loop)e.front=e.n[0]*s+e.n[1]*c>0;
  return mesh.loops;
}
function buildContours(map,tile,relief,points){
  const edges=[],starts=new Map(),normal=[[0,-1],[1,0],[0,1],[-1,0]];
  const key=(x,y)=>x+','+y;
  const open=(x,y)=>!!map[y]?.[x]&&map[y][x]!=='#';
  for(let y=0;y<map.length;y++)for(let x=0;x<map[y].length;x++){
    if(!open(x,y))continue;
    const points=[[x,y],[x+1,y],[x+1,y+1],[x,y+1]];
    for(let d=0;d<4;d++){
      if(open(x+normal[d][0],y+normal[d][1]))continue;
      const a=points[d],b=points[(d+1)%4],edge={a,b,d,n:normal[d],id:edges.length};
      edges.push(edge);const k=key(...a);if(!starts.has(k))starts.set(k,[]);starts.get(k).push(edge);
    }
  }
  const visited=new Set(),loops=[];
  for(const first of edges){
    if(visited.has(first.id))continue;
    const loop=[];let edge=first;
    while(edge&&!visited.has(edge.id)){
      visited.add(edge.id);loop.push(edge);
      const candidates=starts.get(key(...edge.b))??[];
      // Right turn first at a diagonal touch, keeping separate cave rooms separate.
      const preference=[(edge.d+1)%4,edge.d,(edge.d+3)%4,(edge.d+2)%4];
      edge=preference.map(d=>candidates.find(e=>e.d===d&&(!visited.has(e.id)||e.id===first.id))).find(Boolean);
    }
    if(loop.length&&loop[loop.length-1].b[0]===first.a[0]&&loop[loop.length-1].b[1]===first.a[1])loops.push(loop);
  }
  return loops.map(loop=>{
    const vertex=(x,y,nx,ny,taper=1)=>{
      const wx=x*tile,wy=y*tile,corner=nx!==0&&ny!==0;
      const length=Math.hypot(nx,ny)||1;nx/=length;ny/=length;
      const rough=corner?noise(x*.85+3,y*.85-2)*.4:lerp(noise(x*.85+3,y*.85-2)*.4,hash(Math.round(x*13)+10,Math.round(y*13)-7)-.5,taper),fold=noise(x*.8-11,y*.8+5);
      // A restrained, slow-changing profile, not one random peak per tile.
      const z=41+fold*23+rough*16;
      // Taper both bevel and cap into a shared compact corner. A wide cap at a turn
      // can project across the neighbouring face as a dark triangular spike.
      const reach=lerp(5,clamp(13+noise(x*.95-3,y*.95+17)*12+rough*7,9,18),corner?0:taper);
      const ground=relief?.height(wx,wy)??0;
      const p=(r,h)=>{
        const point={wx:wx+nx*r,wy:wy+ny*r,z:ground+h,x:0,y:0};
        points.push(point);
        return point;
      };
      return {corner,foot:p(0,0),lower:p(reach*.22,z*(.19+rough*.13)),mid:p(reach*.57,z*(.55+fold*.21)),ledge:p(reach,z),cap:p(reach+(corner?0.8:lerp(.8,6+rough*3,taper)),z+(corner?0:1.5*taper)),cold:1-smooth((ground+24)/46)};
    };
    const vertices=loop.map((e,i)=>{
      const prev=loop[(i+loop.length-1)%loop.length];
      // Axis-aligned miter of the two outer edge normals; bounded to one tile.
      return vertex(e.a[0],e.a[1],(prev.n[0]+e.n[0])/((prev.n[0]===e.n[0]&&prev.n[1]===e.n[1])?2:1),(prev.n[1]+e.n[1])/((prev.n[0]===e.n[0]&&prev.n[1]===e.n[1])?2:1));
    });
    return loop.map((e,i)=>{
      const a=vertices[i],b=vertices[(i+1)%vertices.length];
      const samples=[a,...[.16,.33,.50,.67,.84].map(t=>{
        const fade=Math.min(a.corner?smooth(t/.48):1,b.corner?smooth((1-t)/.48):1);
        return vertex(lerp(e.a[0],e.b[0],t),lerp(e.a[1],e.b[1],t),...e.n,fade);
      }),b];
      return {...e,samples,front:false};
    });
  });
}
const pointInPolygon=(x,y,poly)=>{
  let inside=false;
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const a=poly[i],b=poly[j];
    if((a.y>y)!==(b.y>y)&&x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x)inside=!inside;
  }
  return inside;
};
function caveWallPolygons(samples){
  const out=[];
  for(let i=0;i<samples.length-1;i++){
    const a=samples[i],b=samples[i+1];
    out.push([a.foot,b.foot,b.lower,a.lower],[a.lower,b.lower,b.mid,a.mid],[a.mid,b.mid,b.ledge,a.ledge],[a.ledge,b.ledge,b.cap,a.cap]);
  }
  return out;
}
function paintConnectedWall(brush,edge,offset){
  const vs=edge.samples,origin=offset??{x:0,y:0};
  const local=p=>({x:p.x-origin.x,y:p.y-origin.y});
  const poly=(...ps)=>brush.fillPoints(ps.map(local),true);
  const line=(a,b)=>{a=local(a);b=local(b);brush.lineBetween(a.x,a.y,b.x,b.y);};
  const cold=vs.reduce((sum,v)=>sum+v.cold,0)/vs.length;
  const light=edge.n[0]*3+edge.n[1]*5;
  const wx=edge.a[0]*64,wy=edge.a[1]*64;
  const baseTone=noise(wx/95,wy/82)*7+vs[3].foot.z*.1;
  const palette=shade=>rgb(53-cold*5+baseTone+light+shade,49+cold*7+baseTone+light+shade,62+cold*5+baseTone+light+shade);
  // Rock is made of broad angular planes. Draw every plane of a given
  // elevation together, so no face overlaps a neighbour's cap at a joint.
  const band=(lower,upper,shade,variance=8)=>{
    for(let i=0;i<vs.length-1;i++){
      const a=vs[i],b=vs[i+1];
      const v=hash(wx+i*13,wy+edge.d*71)-.5;
      brush.fillStyle(palette(shade+v*variance));
      poly(a[lower],b[lower],b[upper],a[upper]);
    }
  };
  if(!edge.front)band('ledge','cap',3,10);
  band('foot','lower',-23,9);band('lower','mid',-7,13);band('mid','ledge',8,17);
  if(edge.front)band('ledge','cap',3,10);
  for(let i=0;i<vs.length-1;i++){
    const a=vs[i],b=vs[i+1];
    const t=noise((wx+i*5)/31+3,wy/26-9)*11;
    const stone=shade=>palette(t+shade);
    // Fractured ledges and shadowed channels, subdued and varied in size.
    brush.fillStyle(stone(-16),.42);poly(a.lower,b.lower,b.mid);
    brush.fillStyle(stone(17),.47);poly(a.mid,b.ledge,a.ledge);
    brush.lineStyle(1.6,stone(24),.58);line(a.ledge,b.ledge);
    const v=hash(wx+i,wy+edge.d);
    const between=(p,q,t)=>({x:lerp(p.x,q.x,t),y:lerp(p.y,q.y,t)});
    // Short, oblique shale traces and small chips, deliberately discontinuous.
    if(v>.52){
      const p=between(a.mid,b.mid,.12+v*.17),q=between(a.mid,b.mid,.68);
      brush.lineStyle(1.6,stone(10),.55);line(p,{x:q.x,y:q.y-1.6});
    }
    if(v>.88){
      const p=between(a.ledge,b.ledge,.35),q=between(a.lower,b.lower,.56);
      const m=between(p,q,.50);
      brush.lineStyle(1.5,stone(-16),.65);line(p,{x:m.x+2,y:m.y});line({x:m.x+2,y:m.y},q);
    }
    for(let k=0;k<2;k++){
      const u=hash(wx+i+k*17,wy-7),v=hash(wy+k*19,wx+i+51);
      const p=between(between(a.lower,b.lower,u),between(a.ledge,b.ledge,u),v);
      const f=local(p);
      brush.fillStyle(stone(k%3?-9:9),.43).fillRect(f.x,f.y,1.6+(k%2)*1.6,1.6);
    }
    brush.lineStyle(2.4,stone(-22),.48);line(a.foot,b.foot);
    // Bedding follows the contour, with a broken highlight over its dark seam.
    if(v>.25){
      brush.lineStyle(2,stone(-18),.65);line(a.mid,b.mid);
      brush.lineStyle(1.6,stone(15),.6);
      line(between(a.mid,a.ledge,.12),between(b.mid,b.ledge,.12));
    }
  }
  if(edge.portal){
    const l=vs[2],m=vs[3],r=vs[4],q=(a,b,t)=>({x:lerp(a.x,b.x,t),y:lerp(a.y,b.y,t)});
    // The recess is painted on the identical rock face, matching both ends.
    // Asymmetry comes from the actual contour profile, not a separate doorway.
    brush.fillStyle(0x11131b);
    poly(l.foot,q(l.lower,l.mid,.31),q(l.mid,l.ledge,.45),q(m.mid,m.ledge,.8),
      q(r.mid,r.ledge,.25),q(r.lower,r.mid,.74),r.foot,m.foot);
    brush.fillStyle(palette(-16),.72);
    poly(l.foot,q(l.lower,l.mid,.31),q(l.mid,l.ledge,.45),q(l.lower,m.lower,.24),q(l.foot,m.foot,.34));
    brush.fillStyle(0x776659,.38);
    poly(q(l.foot,m.foot,.53),q(m.foot,m.lower,.28),q(r.foot,r.lower,.17),q(m.foot,r.foot,.6));
  }
}
export function createCaveWalls(scene,_staticBrush,map,tile){
  scene.caveForeground=[];
  scene.wallPages=null;
  for(const _ of wallPages(scene,map,caveWallContours(map,tile,scene.layout.relief),18)){ /* initial bake */ }
}
function* wallPages(scene,map,loops,rows){
  const edges=loops.flatMap((loop,li)=>loop.map((edge,ei)=>({edge:{...edge,portal:edge.d===2&&map[edge.a[1]-1]?.[edge.b[0]]==="e"},li,ei,loopLength:loop.length})));
  const step=PIXEL_SIZE,frameW=126,frameH=104,cols=16,capacity=cols*rows;
  const serial=scene.caveAtlasSerial=(scene.caveAtlasSerial??0)+1;
  for(let page=0;page*capacity<edges.length;page++){
    const batch=edges.slice(page*capacity,(page+1)*capacity);
    const key='ash-cave-walls-v9-'+scene.sys.settings.key+'-'+serial+'-'+page;
    const texture=scene.textures.createCanvas(key,cols*frameW,Math.ceil(batch.length/cols)*frameH);
    const ctx=texture.context;let remaining=batch.length;
    for(const [index,{edge,li,ei,loopLength}] of batch.entries()){
      const points=edge.samples.flatMap(s=>[s.foot,s.lower,s.mid,s.ledge,s.cap]);
      const left=Math.min(...points.map(p=>p.x)),right=Math.max(...points.map(p=>p.x));
      const top=Math.min(...points.map(p=>p.y)),bottom=Math.max(...points.map(p=>p.y));
      const origin={x:Math.floor((left-4)/step)*step,y:Math.floor((top-4)/step)*step};
      const width=Math.min(frameW,Math.ceil((right-origin.x+4)/step));
      const height=Math.min(frameH,Math.ceil((bottom-origin.y+4)/step));
      const sx=(index%cols)*frameW,sy=Math.floor(index/cols)*frameH;
      ctx.save();ctx.beginPath();ctx.rect(sx,sy,width,height);ctx.clip();ctx.translate(sx,sy);
      // Capture the exact atlas texels while painting. No texture readback.
      const mask={x:origin.x,y:origin.y,width,height,bits:new Uint8Array(width*height)};
      paintConnectedWall(new PixelBrush({
        fillStyle(color,alpha=1){ctx.fillStyle='#'+color.toString(16).padStart(6,'0');ctx.globalAlpha=alpha;},
        fillRect(a,b,w,h){
          const x=Math.round(a/step),y=Math.round(b/step),dx=Math.round(w/step),dy=Math.round(h/step);
          ctx.fillRect(x,y,dx,dy);
          if(ctx.globalAlpha<.8)return;
          const l=Math.max(0,x),r=Math.min(width,x+dx);
          if(r>l)for(let row=Math.max(0,y);row<Math.min(height,y+dy);row++)mask.bits.fill(1,row*width+l,row*width+r);
        },
      },step),edge,origin);
      ctx.restore();
      const id='wall-'+index;texture.add(id,0,sx,sy,width,height);
      const depthY=Math.max(...edge.samples.map(s=>s.foot.y))+2;
      const image=scene.add.image(origin.x,origin.y,key,id).setOrigin(0).setScale(step)
        .setDepth(10000+depthY).setName('cave-wall');
      const slot=page*capacity+index,old=scene.caveForeground[slot]?.image;
      if(old){image.setAlpha(old.alpha);old.destroy();}
      scene.caveForeground[slot]={image,mask,left:left-step,right:right+step,top:top-step,bottom:bottom+step,depthY,
        footline:edge.samples.map(s=>s.foot),loop:li,index:ei,loopLength,front:edge.front};
      image.once('destroy',()=>{if(--remaining===0){const textures=scene.textures;queueMicrotask(()=>{if(textures?.exists(key))textures.remove(key);});}});
    }
    texture.refresh();texture.setFilter(1);
    yield;
  }
}
// Keep wall objects alive while their shared contour vertices move.
export function rotateWalls(scene,settled){
  const camera=scene.cameras.main;
  const focus=scene.cameraAnchor??project(scene.position.x,scene.position.y);
  const loops=caveWallContours(scene.layout.grid,64,scene.layout.relief);
  // A new turn discards any unpainted pages. Dynamic faces stay visible
  // until each replacement texture is ready, including during rapid turns.
  scene.wallPages=settled?wallPages(scene,scene.layout.grid,loops,2):null;
  for(const wall of scene.caveForeground){
    const edge=loops[wall.loop][wall.index];
    edge.portal=edge.d===2&&scene.layout.grid[edge.a[1]-1]?.[edge.b[0]]==='e';
    const mid=edge.samples[3].foot;
    if(Math.abs(mid.x-focus.x)>camera.width/(2*camera.zoom)+165||Math.abs(mid.y-focus.y)>camera.height/(2*camera.zoom)+180){
      wall.image.setVisible(false);
      continue;
    }
    wall.image.setVisible(true);
    const pts=edge.samples.flatMap(s=>[s.foot,s.lower,s.mid,s.ledge,s.cap]);
    const footline=edge.samples.map(s=>s.foot);
    Object.assign(wall,{mask:null,left:Math.min(...pts.map(p=>p.x)),right:Math.max(...pts.map(p=>p.x)),
      top:Math.min(...pts.map(p=>p.y)),bottom:Math.max(...pts.map(p=>p.y)),
      depthY:Math.max(...footline.map(p=>p.y))+2,footline,front:edge.front,polygons:caveWallPolygons(edge.samples)});
    if(!wall.image.clear){
      const alpha=wall.image.alpha;
      wall.image.destroy();
      wall.image=scene.add.graphics().setAlpha(alpha).setName('cave-wall');
    }
    const g=wall.image.clear().setDepth(10000+wall.depthY);
    paintConnectedWall(g,edge);
  }
}
function polygonIntersectsRect(poly,left,top,right,bottom){
  if(poly.some(p=>p.x>=left&&p.x<=right&&p.y>=top&&p.y<=bottom))return true;
  const corners=[{x:left,y:top},{x:right,y:top},{x:right,y:bottom},{x:left,y:bottom}];
  if(corners.some(p=>pointInPolygon(p.x,p.y,poly)))return true;
  // Liang-Barsky segment clipping catches even thin slivers crossing the actor
  // between the old sparse point samples.
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length],dx=b.x-a.x,dy=b.y-a.y;
    let lo=0,hi=1,hit=true;
    for(const [p,q] of [[-dx,a.x-left],[dx,right-a.x],[-dy,a.y-top],[dy,bottom-a.y]]){
      if(Math.abs(p)<1e-8){if(q<0){hit=false;break;}}
      else {const t=q/p;if(p<0)lo=Math.max(lo,t);else hi=Math.min(hi,t);if(lo>hi){hit=false;break;}}
    }
    if(hit)return true;
  }
  return false;
}
export function wallDepthAtX(wall,x){
  if(!wall.footline?.length)return wall.depthY;
  let best=Infinity,y=wall.depthY;
  for(let i=1;i<wall.footline.length;i++){
    const a=wall.footline[i-1],b=wall.footline[i],dx=b.x-a.x;
    const t=Math.abs(dx)<1e-8?.5:clamp((x-a.x)/dx,0,1);
    const px=lerp(a.x,b.x,t),distance=Math.abs(x-px);
    if(distance<best){best=distance;y=lerp(a.y,b.y,t);}
  }
  return y;
}
// Measure intersection area of the actual body scanlines and opaque rock.
// During orbit, transient vector faces replace atlas images.
export function caveCoverage(wall,actor){
  const mask=wall.mask;
  let covered=0,total=0;
  for(const [l,t,r,b] of actor.occlusionSpans){
    const left=actor.x+l,right=actor.x+r,top=actor.y+t,bottom=actor.y+b;
    total+=(r-l)*(b-t);
    if(right<=wall.left||left>=wall.right||bottom<=wall.top||top>=wall.bottom)continue;
    if(mask){
      const x0=(left-mask.x)/PIXEL_SIZE,x1=(right-mask.x)/PIXEL_SIZE;
      const y0=(top-mask.y)/PIXEL_SIZE,y1=(bottom-mask.y)/PIXEL_SIZE;
      for(let j=Math.max(0,Math.floor(y0));j<Math.min(mask.height,y1);j++){
        const dy=Math.min(j+1,y1)-Math.max(j,y0);
        for(let i=Math.max(0,Math.floor(x0));i<Math.min(mask.width,x1);i++){
          if(mask.bits[j*mask.width+i])covered+=dy*(Math.min(i+1,x1)-Math.max(i,x0))*PIXEL_SIZE**2;
        }
      }
    }else{
      for(let x=left;x<right-.001;x+=PIXEL_SIZE){
        const w=Math.min(PIXEL_SIZE,right-x);
        if(!wall.polygons||wall.polygons.some(poly=>pointInPolygon(x+w*.5,(top+bottom)*.5,poly)))covered+=w*(b-t);
      }
    }
  }
  return total?clamp(covered/total,0,1):0;
}
function behindWall(wall,actor){
  return wall.front!==false&&actor.y<wallDepthAtX(wall,actor.x)-.15&&
    (!Number.isFinite(actor.depth)||!Number.isFinite(wall.image?.depth)||actor.depth<wall.image.depth);
}
export function caveWallObscures(wall,actor){
  // The wall must actually render in front. Mere proximity or a wall under
  // the character cannot make it transparent.
  if(!behindWall(wall,actor))return false;
  if(wall.mask&&actor.occlusionSpans)return caveCoverage(wall,actor)>0;
  const spans=actor.occlusionSpans?.length?actor.occlusionSpans:[[-9,-34,9,2]];
  if(!wall.polygons){
    return spans.some(([l,t,r,b])=>actor.x+r>wall.left&&actor.x+l<wall.right&&actor.y+b>wall.top&&actor.y+t<wall.bottom);
  }
  return spans.some(([l,t,r,b])=>{
    const left=actor.x+l+.12,right=actor.x+r-.12,top=actor.y+t+.12,bottom=actor.y+b-.12;
    if(right<=wall.left||left>=wall.right||bottom<=wall.top||top>=wall.bottom)return false;
    return wall.polygons.some(poly=>polygonIntersectsRect(poly,left,top,right,bottom));
  });
}
export function updateCaveOcclusion(scene,actors,delta=16){
  const walls=scene.caveForeground??[],bodies=[];
  for(const actor of actors){
    if(!actor||actor.visible===false)continue;
    const spans=actor.occlusionSpans??[[-9,-34,9,2]];
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
    for(const [l,t,r,b] of spans){left=Math.min(left,l);right=Math.max(right,r);top=Math.min(top,t);bottom=Math.max(bottom,b);}
    bodies.push({actor,spans,left:left+actor.x,right:right+actor.x,top:top+actor.y,bottom:bottom+actor.y,relations:[]});
  }
  // Wall vs wall order belongs to the terrain, not to the passing player.
  // Changing a whole face's depth at the actor's current x makes adjoining
  // faces swap draw order and flash at the miter even with unchanged alpha.
  for(const wall of walls){
    if(!wall.image.scene||wall.image.visible===false)continue;
    const depth=10000+wall.depthY;
    if(wall.image.setDepth&&wall.image.depth!==depth)wall.image.setDepth(depth);
    wall.occlusionCoverage=0;
    for(const body of bodies){
      if(body.right<=wall.left||body.left>=wall.right||body.bottom<=wall.top||body.top>=wall.bottom)continue;
      const a=body.actor,fraction=caveCoverage(wall,{x:a.x,y:a.y,occlusionSpans:body.spans});
      if(fraction<=.001)continue;
      const line=wallDepthAtX(wall,a.x),inFront=a.y>=line-.15;
      body.relations.push({wall,depth,inFront,fraction,distance:Math.abs(a.y-line)});
    }
  }
  // Put only the actor on the appropriate side of the stable rock faces.
  // In an ambiguous corner prefer the visible side of a front contact;
  // the genuinely occluding faces still fade according to their coverage.
  for(const {actor,relations} of bodies){
    const base=10000+actor.y+.01;
    let lower=-Infinity,upper=Infinity;
    for(const r of relations){
      if(r.inFront)lower=Math.max(lower,r.depth+.02);
      else upper=Math.min(upper,r.depth-.02);
    }
    const depth=lower<=upper?clamp(base,lower,upper):Math.max(base,lower);
    if(actor.setDepth){if(actor.depth!==depth)actor.setDepth(depth);}
    else actor.depth=depth;
    for(const r of relations){
      if(!r.inFront&&r.wall.front!==false)r.wall.occlusionCoverage=Math.max(r.wall.occlusionCoverage,r.fraction);
    }
  }
  for(const wall of walls){
    if(!wall.image.scene||wall.image.visible===false)continue;
    const coverage=wall.occlusionCoverage??0;
    const target=1-.50*smooth((coverage-.10)/.24),current=wall.image.alpha;
    if(target===current)continue;
    const factor=1-Math.exp(-Math.min(delta,80)/(target<current?62:95));
    if(Math.abs(target-current)>.004)wall.image.setAlpha(current+(target-current)*factor);
    else wall.image.setAlpha(target);
  }
  sortCaveDecor(scene);
}

// Keep fixed flora on its own side of locally sorted walls. Cache genuine
// intersections per angle instead of changing its opacity or moving it.
export function sortCaveDecor(scene){
  const decor=scene.caveDecor??[],walls=scene.caveForeground??[];
  if(!decor.length)return;
  const yaw=scene.viewAngle??cameraSettings.yaw,serial=scene.caveAtlasSerial??0;
  if(scene.caveDecorSort?.yaw!==yaw||scene.caveDecorSort?.serial!==serial||scene.caveDecorSort?.count!==decor.length){
    const entries=[];
    for(const view of decor){
      if(!view.scene||!view.occlusionSpans?.length)continue;
      let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
      for(const [l,t,r,b] of view.occlusionSpans){left=Math.min(left,l+view.x);top=Math.min(top,t+view.y);right=Math.max(right,r+view.x);bottom=Math.max(bottom,b+view.y);}
      const relations=[];
      for(let index=0;index<walls.length;index++){
        const wall=walls[index];
        if(right<=wall.left||left>=wall.right||bottom<=wall.top||top>=wall.bottom||caveCoverage(wall,view)<=.001)continue;
        const line=wallDepthAtX(wall,view.x);
        relations.push({index,inFront:view.y>=line-.15,distance:Math.abs(view.y-line)});
      }
      if(relations.length)entries.push({view,relations});
    }
    scene.caveDecorSort={yaw,serial,count:decor.length,entries};
  }
  for(const {view,relations} of scene.caveDecorSort.entries){
    if(!view.scene)continue;
    const base=10000+view.y;
    let lower=-Infinity,upper=Infinity,closest=null;
    for(const r of relations){
      const image=walls[r.index]?.image;
      if(!image?.scene||image.visible===false||!Number.isFinite(image.depth))continue;
      const depth=image.depth+(r.inFront?.02:-.02);
      if(r.inFront)lower=Math.max(lower,depth);else upper=Math.min(upper,depth);
      if(!closest||r.distance<closest.distance)closest={...r,depth};
    }
    const next=lower<=upper?clamp(base,lower,upper):(closest?.inFront?Math.max(base,closest.depth):Math.min(base,closest?.depth??base));
    if(view.depth!==next)view.setDepth(next);
  }
}
