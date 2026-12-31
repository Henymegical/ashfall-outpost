// Canonical spherical world geometry. Never wrap planar X/Y; the unit radial
// vector is the physical location, the chart is just a stable address.
// A face is a cube map chart, projected radially onto a sphere. The existing
// 65,536-square continent can remain one authored face during migration.
export const PLANET_FACE_SIZE=65536;
export const PLANET_RADIUS=PLANET_FACE_SIZE/2;
const X=[1,0,0],Y=[0,1,0],Z=[0,0,1];
const neg=a=>a.map(v=>-v);
export const PLANET_FACES=Object.freeze([
 {id:'px',normal:X,u:Y,v:Z},{id:'nx',normal:neg(X),u:neg(Y),v:Z},
 {id:'py',normal:Y,u:neg(X),v:Z},{id:'ny',normal:neg(Y),u:X,v:Z},
 {id:'pz',normal:Z,u:Y,v:neg(X)},{id:'nz',normal:neg(Z),u:Y,v:X},
].map(f=>Object.freeze({id:f.id,normal:Object.freeze(f.normal),u:Object.freeze(f.u),v:Object.freeze(f.v)})));
export const dot3=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const cross3=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const scale3=(a,k)=>a.map(v=>v*k);
export const add3=(a,b)=>a.map((v,i)=>v+b[i]);
export const normalize3=a=>{const n=Math.hypot(...a);if(!Number.isFinite(n)||n<1e-12)throw new RangeError('invalid radial vector');return scale3(a,1/n);};
const faceById=id=>{const f=PLANET_FACES.find(p=>p.id===id);if(!f)throw new RangeError('invalid planet face');return f;};
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
export function chartRadial(face,x,y,size=PLANET_FACE_SIZE){
 const f=faceById(face);return normalize3(add3(f.normal,add3(scale3(f.u,2*x/size-1),scale3(f.v,2*y/size-1))));
}
export function canonicalChart(radial,size=PLANET_FACE_SIZE){
 const n=normalize3(radial);let f=PLANET_FACES[0],best=-Infinity;
 for(const p of PLANET_FACES){const d=dot3(n,p.normal);if(d>best+1e-12){f=p;best=d;}}
 return {face:f.id,x:clamp((dot3(n,f.u)/best+1)*size/2,0,size),y:clamp((dot3(n,f.v)/best+1)*size/2,0,size)};
}
export function chartCell(radial,cell=32,size=PLANET_FACE_SIZE){
 const a=canonicalChart(radial,size),n=Math.ceil(size/cell);
 return {face:a.face,i:clamp(Math.floor(a.x/cell),0,n-1),j:clamp(Math.floor(a.y/cell),0,n-1)};
}
export function nextChartCell(address,di,dj,cell=32,size=PLANET_FACE_SIZE){
 return chartCell(chartRadial(address.face,(address.i+.5+di)*cell,(address.j+.5+dj)*cell,size),cell,size);
}
export const cellKey=({face,i,j})=>face+':'+i+':'+j;
export function spherePoint(radial,height=0,radius=PLANET_RADIUS){return scale3(normalize3(radial),radius+height);}
export function planetDistance(a,b,radius=PLANET_RADIUS){
 const n=normalize3(a),m=normalize3(b);return radius*Math.atan2(Math.hypot(...cross3(n,m)),clamp(dot3(n,m),-1,1));
}
export function tangentFrame(radial,heading=null){
 const up=normalize3(radial),fallback=Math.abs(dot3(up,Z))>.94?X:Z;
 const ref=heading??fallback;let h=add3(ref,scale3(up,-dot3(ref,up)));
 if(Math.hypot(...h)<1e-9)h=add3(fallback,scale3(up,-dot3(fallback,up)));
 const forward=normalize3(h),right=normalize3(cross3(forward,up));return {up,forward,right};
}
// Exponential map on S². Keep body heading by parallel transport along the
// actual great-circle arc, including poles and face edges.
export function walkSphere(frame,rightDistance,forwardDistance,radius=PLANET_RADIUS){
 const f=tangentFrame(frame.up,frame.forward),length=Math.hypot(rightDistance,forwardDistance);
 if(!length)return f;
 const direction=scale3(add3(scale3(f.right,rightDistance),scale3(f.forward,forwardDistance)),1/length);
 const angle=length/radius,c=Math.cos(angle),s=Math.sin(angle);
 const up=normalize3(add3(scale3(f.up,c),scale3(direction,s)));
 const tangent=add3(scale3(f.up,-s),scale3(direction,c));
 const side=cross3(f.up,direction),heading=add3(scale3(tangent,dot3(f.forward,direction)),scale3(side,dot3(f.forward,side)));
 return tangentFrame(up,heading);
}
// Seeded height based on the physical vector, not chart coordinates: the
// same rock vertex and gradient exist on both sides of any chart boundary.
export function sphericalRelief(radial,seed=1){
 const [x,y,z]=normalize3(radial),p=(Number(seed)>>>0)%65521*.0187;
 return 68*Math.sin(13*x+5*y-8*z+p)*Math.cos(11*z-4*y-p*.8)
  +35*Math.sin(27*y+9*z+6*x-p*.6)*Math.sin(21*x-13*z+p)
  +12*Math.sin(71*x+41*y-37*z+p);
}
export function radialGravity(point,magnitude=9.81){return scale3(normalize3(point),-magnitude);}
export function caveRadialPoint(radial,surfaceHeight,depth,radius=PLANET_RADIUS){
 if(!Number.isFinite(depth)||depth<0||depth>=radius+surfaceHeight)throw new RangeError('invalid cave depth');
 return spherePoint(radial,surfaceHeight-depth,radius);
}

// Unclamped coordinates of a physical point on a chosen chart. Used to
// collect a bounded neighborhood on each adjacent face, never to teleport.
export function pointsOnChart(radial,face,size=PLANET_FACE_SIZE){
 const n=normalize3(radial),f=faceById(face),den=dot3(n,f.normal);if(den<=0)return null;
 return {face,x:(dot3(n,f.u)/den+1)*size/2,y:(dot3(n,f.v)/den+1)*size/2};
}
export function localPlanetCells(radial,{cell=64,span=800,size=PLANET_FACE_SIZE}={}){
 const rows=Math.ceil(size/cell),cells=[];
 for(const face of PLANET_FACES){
  const c=pointsOnChart(radial,face.id,size);if(!c||c.x+span<0||c.y+span<0||c.x-span>size||c.y-span>size)continue;
  const x0=clamp(Math.floor((c.x-span)/cell),0,rows-1),x1=clamp(Math.floor((c.x+span)/cell),0,rows-1);
  const y0=clamp(Math.floor((c.y-span)/cell),0,rows-1),y1=clamp(Math.floor((c.y+span)/cell),0,rows-1);
  for(let j=y0;j<=y1;j++)for(let i=x0;i<=x1;i++)cells.push({face:face.id,i,j});
 }
 return cells;
}
export function stablePlanetHash(address,seed=1){
 let h=(Number(seed)>>>0)^0x85ebca6b;
 for(const n of [PLANET_FACES.findIndex(f=>f.id===address.face),address.i,address.j]){
  h=Math.imul(h^n,0x45d9f3b);h^=h>>>16;
 }
 return h>>>0;
}
