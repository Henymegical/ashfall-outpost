import {groundMesh} from './ground-mesh.js';
import {basis,footprint,project} from './projection.js';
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
export function paintCaveMaterial(scene,map,tile){
  const corners=footprint(0,0,map[0].length*tile,map.length*tile);
  const x0=Math.floor(Math.min(...corners.map(p=>p.x)))-850,y0=Math.floor(Math.min(...corners.map(p=>p.y)))-700;
  const x1=Math.ceil(Math.max(...corners.map(p=>p.x)))+850,y1=Math.ceil(Math.max(...corners.map(p=>p.y)))+700;
  const step=3.0,w=Math.ceil((x1-x0)/step),h=Math.ceil((y1-y0)/step);
  let seed=0;for(const row of map)for(const ch of row)seed=(Math.imul(seed,31)+ch.charCodeAt(0))|0;
  const key='ash-cave-material-v4-'+scene.sys.settings.key+'-'+seed;
  if(!scene.textures.exists(key)){
    const tex=scene.textures.createCanvas(key,w,h),ctx=tex.context;
    const img=ctx.createImageData(w,h),pixels=img.data,distance=caveDistanceField(map,tile);
    const {c:cos,s}=basis(),sin=-s,sqrt2=Math.SQRT2;
    for(let j=0;j<h;j++){
      const sy=y0+(j+.5)*step,gy=sy*sqrt2;
      for(let i=0;i<w;i++){
        const sx=x0+(i+.5)*step,x=sx*cos-gy*sin,y=sx*sin+gy*cos;
        const open=caveFloor(map,x,y,tile),d=Math.abs(distance(x,y));
        const macro=noise(x/132,y/119),stone=noise(x/35+13,y/30-9),grain=hash(i,j)-.5;
        const cool=1-smooth((y-450)/630);
        let r,g,b;
        if(open){
          const shadow=1-smooth(d/48);
          const tone=macro*9+stone*7+grain*5-shadow*15;
          const seams=(Math.abs(Math.sin((x+y*.52)/27+macro*4))<.042&&stone>.06)?-7:0;
          r=46-cool*6+tone+seams;g=43+cool*5+tone+seams;b=53+cool*3+tone+seams;
        }else{
          const near=1-smooth(d/205);
          const slate=noise(x/73+7,y/52-3);
          const rubble=noise(x/49+macro*2,y/42+stone*2);
          // Solid rock has no local illumination source. Keep variations in the material subtle and fine.
          const tone=macro*3+stone*4+slate*3+rubble*3+grain*4;
          const strata=Math.sin((x*.45+y)/24+macro*8+slate*4);
          const fracture=stone>.06&&slate>.07&&Math.abs(strata)<.052?-4:0;
          r=24+near*6-cool*near*2+tone+fracture;
          g=23+near*5+cool*near*2+tone+fracture;
          b=32+near*6+cool*near*2+tone+fracture;
        }
        const k=(j*w+i)*4;
        pixels[k]=r;pixels[k+1]=g;pixels[k+2]=b;pixels[k+3]=255;
      }
    }
    ctx.putImageData(img,0,0);tex.refresh();tex.setFilter(1);
  }
  const image=scene.add.image(x0,y0,key).setOrigin(0).setScale(step).setDepth(-12);
  image.once('destroy',()=>{if(scene.textures.exists(key))scene.textures.remove(key);});
  return groundMesh(image,map[0].length*tile,map.length*tile,false);
}

// Every exposed tile edge belongs to a continuous oriented contour. At a
// corner, both neighbouring edges share the *same* bevel and cap vertices.
export function caveWallContours(map,tile=64){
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
      const length=Math.hypot(nx,ny)||1;nx/=length;ny/=length;const out=project(nx,ny);
      const rough=corner?noise(x*.85+3,y*.85-2)*.4:lerp(noise(x*.85+3,y*.85-2)*.4,hash(Math.round(x*13)+10,Math.round(y*13)-7)-.5,taper),fold=noise(x*.8-11,y*.8+5);
      // A restrained, slow-changing profile, not one random peak per tile.
      const z=34+fold*22+rough*23+Math.max(0,out.y)*12;
      // Taper both bevel and cap into a shared compact corner. A wide cap at a turn
      // can project across the neighbouring face as a dark triangular spike.
      const reach=lerp(5,clamp(18+noise(x*.95-3,y*.95+17)*17+rough*10,12,25),corner?0:taper);
      const base=project(wx+nx*(2+rough*3),wy+ny*(2+rough*3));
      const p=(r,h)=>({x:base.x+out.x*r,y:base.y+out.y*r-h});
      return {corner,foot:base,lower:p(reach*.22,z*(.19+rough*.13)),mid:p(reach*.57,z*(.55+fold*.21)),ledge:p(reach,z),cap:p(reach+(corner?0.8:lerp(.8,6+rough*3,taper)),z+(corner?0:1.5*taper)),cold:1-smooth((wy-570)/170)};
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
      return {...e,samples,front:project(...e.n).y>0};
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
  const light=edge.front?-1:3;
  const wx=edge.a[0]*64,wy=edge.a[1]*64;
  const baseTone=noise(wx/95,wy/82)*4;
  const palette=shade=>rgb(52-cold*5+baseTone+light+shade,46+cold*8+baseTone+light+shade,57+cold*6+baseTone+light+shade);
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
  if(!edge.front)band('ledge','cap',-8,11);
  band('foot','lower',-12,9);band('lower','mid',-1,13);band('mid','ledge',5,17);
  if(edge.front)band('ledge','cap',-8,11);  for(let i=0;i<vs.length-1;i++){
    const a=vs[i],b=vs[i+1];
    const t=noise((wx+i*5)/31+3,wy/26-9)*11;
    const stone=shade=>palette(t+shade);
    // Fractured ledges and shadowed channels, subdued and varied in size.
    brush.fillStyle(stone(-5),.30);poly(a.lower,b.lower,b.mid,a.mid);
    brush.fillStyle(stone(4),.26);poly(a.mid,b.mid,b.ledge,a.ledge);    const v=hash(wx+i,wy+edge.d);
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
    for(let k=0;k<5;k++){
      const u=hash(wx+i+k*17,wy-7),v=hash(wy+k*19,wx+i+51);
      const p=between(between(a.lower,b.lower,u),between(a.ledge,b.ledge,u),v);
      const f=local(p);
      brush.fillStyle(stone(k%3?-9:9),.43).fillRect(f.x,f.y,1.6+(k%2)*1.6,1.6);
    }
    brush.lineStyle(2.4,stone(-18),.38);line(a.foot,b.foot);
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
  for(const _ of wallPages(scene,map,caveWallContours(map,tile),18)){ /* initial bake */ }
}
function* wallPages(scene,map,loops,rows){
  const edges=loops.flatMap((loop,li)=>loop.map((edge,ei)=>({edge:{...edge,portal:edge.d===2&&map[edge.a[1]-1]?.[edge.b[0]]==="e"},li,ei,loopLength:loop.length})));
  const step=PIXEL_SIZE,frameW=126,frameH=104,cols=16,capacity=cols*rows;
  const serial=scene.caveAtlasSerial=(scene.caveAtlasSerial??0)+1;
  for(let page=0;page*capacity<edges.length;page++){
    const batch=edges.slice(page*capacity,(page+1)*capacity);
    const key='ash-cave-walls-v8-'+scene.sys.settings.key+'-'+serial+'-'+page;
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
      paintConnectedWall(new PixelBrush({
        fillStyle(color,alpha=1){ctx.fillStyle='#'+color.toString(16).padStart(6,'0');ctx.globalAlpha=alpha;},
        fillRect(a,b,w,h){ctx.fillRect(Math.round(a/step),Math.round(b/step),Math.round(w/step),Math.round(h/step));},
      },step),edge,origin);
      ctx.restore();
      const id='wall-'+index;texture.add(id,0,sx,sy,width,height);
      const depthY=Math.max(...edge.samples.map(s=>s.foot.y))+2;
      const image=scene.add.image(origin.x,origin.y,key,id).setOrigin(0).setScale(step)
        .setDepth(10000+depthY).setName('cave-wall');
      const slot=page*capacity+index,old=scene.caveForeground[slot]?.image;
      if(old){image.setAlpha(old.alpha);old.destroy();}
      scene.caveForeground[slot]={image,left,right,top,bottom,depthY,polygons:caveWallPolygons(edge.samples),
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
  const focus=project(scene.position.x,scene.position.y);
  const loops=caveWallContours(scene.layout.grid,64);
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
    Object.assign(wall,{left:Math.min(...pts.map(p=>p.x)),right:Math.max(...pts.map(p=>p.x)),
      top:Math.min(...pts.map(p=>p.y)),bottom:Math.max(...pts.map(p=>p.y)),
      depthY:Math.max(...footline.map(p=>p.y))+2,footline,front:edge.front,polygons:caveWallPolygons(edge.samples)});
    if(!wall.image.clear){
      wall.image.destroy();
      wall.image=scene.add.graphics().setName('cave-wall');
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
export function caveWallObscures(wall,actor){
  // The wall must actually render in front. Mere proximity or a wall under
  // the character cannot make it transparent.
  const localDepth=wallDepthAtX(wall,actor.x);
  const behind=actor.y<localDepth-.15&&(!Number.isFinite(actor.depth)||!Number.isFinite(wall.image?.depth)||actor.depth<wall.image.depth);
  if(!behind)return false;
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
  const now=performance.now(),elapsed=Math.max(delta,now-(scene.caveOcclusionTime??now));scene.caveOcclusionTime=now;
  const factor=1-Math.exp(-Math.min(elapsed,250)/90),walls=scene.caveForeground??[];

  for(const wall of walls){
    if(!wall.image.scene||wall.image.visible===false)continue;
    // Sort a long sloping wall by its contact line at the closest visible
    // actor, not the furthest endpoint. A player standing in front of that
    // face must render in front and cannot trigger transparency.
    let localActor=null,nearest=Infinity;
    for(const a of actors){
      if(!a||a.visible===false||a.x+15<wall.left||a.x-15>wall.right||a.y+4<wall.top||a.y-38>wall.bottom)continue;
      const d=Math.abs(a.y-wallDepthAtX(wall,a.x));
      if(d<nearest){nearest=d;localActor=a;}
    }
    const depth=10000+(localActor?wallDepthAtX(wall,localActor.x)+.005:wall.depthY);
    if(wall.image.setDepth&&wall.image.depth!==depth)wall.image.setDepth(depth);
    const target=actors.some(a=>a&&a.visible!==false&&caveWallObscures(wall,a))?.30:1;
    const current=wall.image.alpha;
    if(target===1){if(current!==1)wall.image.setAlpha(1);continue;}
    if(target===.30&&current>.55){wall.image.setAlpha(.55);continue;}
    if(Math.abs(target-current)>.004)wall.image.setAlpha(current+(target-current)*factor);
    else if(current!==target)wall.image.setAlpha(target);
  }
}