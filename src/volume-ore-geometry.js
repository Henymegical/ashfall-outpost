import {gridFaceAt,physicalVolumeGridGround} from '../shared/simulation/volume-grid.js';
import {surfaceOreKey,surfaceOrePalette} from '../shared/simulation/surface-geology.js';
import {vadd,vnorm,vscale,vsub,vdot} from '../shared/simulation/planet-volume.js';
import {VOLUME_SUN} from './volume-shadow-geometry.js';
const fallback={side:0x514b49,top:[0x81796e,0x94897b,0x72685d],edge:0xb5aa95};
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function seeded(seed){let n=seed>>>0;return ()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296;};}
const mix=(s,x,y)=>Math.imul(s^Math.imul(x,73856093)^Math.imul(y,19349663),83492791);
const rgb=color=>[color>>16&255,color>>8&255,color&255].map(n=>n/255);
// An exposed ore seam belongs to its real cell and its local rock surface.
// A broad, partly embedded ridge, not eleven detached isometric sprites;
// smaller chips share a stable local geological orientation. No simulation
// fields, reserve values or mining addresses are modified.
export function volumeOreGeometry(world,p){
 const face=gridFaceAt(p.x,p.y)?.face;if(!face)return null;
 const material=surfaceOreKey(p),palette=surfaceOrePalette[material]??fallback,extent=Math.min(p.w,p.h),scale=extent/32,remaining=Math.max(.12,Math.min(1,(p.reserve??48)/48)),size=.66+.34*Math.sqrt(remaining),r=seeded(mix(world.seed,p.x,p.y)),band=seeded(mix(world.seed,Math.floor(p.x/128),Math.floor(p.y/128))),heading=band()*Math.PI+(r()-.5)*.62;
 const axes=[Math.cos(heading),Math.sin(heading)],side=[-axes[1],axes[0]],vertices=[],centers=[],samples=new Map();
 const point=(x,y,z)=>{const limit=extent*.49;x=Math.max(-limit,Math.min(limit,x));y=Math.max(-limit,Math.min(limit,y));const u=p.x+p.w/2+x,v=p.y+p.h/2+y,k=u.toFixed(3)+':'+v.toFixed(3);let g=samples.get(k);if(!g){g=physicalVolumeGridGround(world,u,v,{accurate:true,faceHint:face});samples.set(k,g);}return vadd(g,vscale(vnorm(g),z));};
 const push=(a,b,c,color,highlight=false)=>{let n=vnorm(cross(vsub(b,a),vsub(c,a)));if(vdot(n,vnorm(a))<-.2)n=vscale(n,-1);const tone=highlight?1:.76+.24*Math.max(0,vdot(n,VOLUME_SUN)),col=rgb(color).map(x=>x*tone);for(const q of [a,b,c])vertices.push(...q,...col);};
 function rock(cx,cy,major,minor,topHeight,angle,main){
  const c=Math.cos(angle),s=Math.sin(angle),count=main?7:5,local=(x,y)=>[cx+x*c-y*s,cy+x*s+y*c],base=[],top=[];
  for(let i=0;i<count;i++){const t=2*Math.PI*i/count,rough=.76+r()*.24,[x,y]=local(Math.cos(t)*major*rough,Math.sin(t)*minor*rough);base.push(point(x,y,-.55*scale));const [u,v]=local(Math.cos(t)*major*rough*(.68+r()*.16),Math.sin(t)*minor*rough*(.60+r()*.23));top.push(point(u,v,topHeight*(.55+r()*.45)));}
  const peak=point(...local((r()-.5)*major*.26,(r()-.5)*minor*.23),topHeight*1.04);centers.push(peak);
  for(let i=0;i<count;i++){const j=(i+1)%count;push(base[i],base[j],top[j],palette.side);push(base[i],top[j],top[i],palette.side);const color=palette.top[Math.floor(r()*palette.top.length)];push(top[i],top[j],peak,color);}
  // One restrained actual mineral facet across the ridge. No shiny stripe
  // at every cell corner; highlight belongs to the exposed material.
  const i=Math.floor(r()*count),j=(i+1)%count,a=top[i],b=top[j],ap=vadd(vscale(a,.84),vscale(peak,.16)),bp=vadd(vscale(b,.84),vscale(peak,.16));push(vadd(a,vscale(vnorm(a),.12)),vadd(b,vscale(vnorm(b),.12)),vadd(bp,vscale(vnorm(bp),.12)),palette.edge,true);push(vadd(a,vscale(vnorm(a),.12)),vadd(bp,vscale(vnorm(bp),.12)),vadd(ap,vscale(vnorm(ap),.12)),palette.edge,true);
 }
 const shift=(r()-.5)*3*scale,shift2=(r()-.5)*3*scale,cx=axes[0]*shift+side[0]*shift2,cy=axes[1]*shift+side[1]*shift2;
 const mainMajor=(material==='ice'?11+r()*2:9+r()*2)*scale*size,mainMinor=(material==='ice'?5.8+r()*2:4.8+r()*2.2)*scale*size,mainHeight=(material==='ice'?2.0:material==='ore'?2.2:3.1)+r()*1.7;
 rock(cx,cy,mainMajor,mainMinor,mainHeight*scale*size,heading,true);
 const count=remaining<.15?1:2+Math.floor(r()*2);
 for(let i=0;i<count;i++){const sign=i%2?1:-1,d=(7.8+r()*2.2)*scale,along=(r()-.5)*8*scale,x=cx+side[0]*sign*d+axes[0]*along,y=cy+side[1]*sign*d+axes[1]*along,cap=extent*.5-3*scale;if(Math.abs(x)>cap||Math.abs(y)>cap)continue;rock(x,y,(2.3+r()*1.4)*scale*size,(1.6+r()*1.1)*scale*size,(1.0+r()*1.8)*scale*size,heading+(r()-.5)*.8,false);}
 return {vertices:new Float32Array(vertices),centers,material,groundSamples:samples.size};
}
