// Tileable authored-pixel microdetail, derived from the original terrain
// palette, shale lines, embedded pebbles and regolith pattern. Applied to
// actual XYZ surfaces through triplanar mapping; never a flat world image.
const wrap=(n,s)=>(n%s+s)%s;
const hash=(x,y,seed=0)=>{let n=Math.imul(x+173,1597334677)^Math.imul(y+271,3812015801)^seed;n=Math.imul(n^(n>>>16),0x7feb352d);return ((n^(n>>>15))>>>0)/4294967295;};
const lerp=(a,b,t)=>a+(b-a)*t,smooth=t=>t*t*(3-2*t);
function periodicNoise(x,y,size,period,seed){const scale=size/period,q=x/scale,r=y/scale,i=Math.floor(q),j=Math.floor(r),u=smooth(q-i),v=smooth(r-j),h=(a,b)=>hash(wrap(a,period),wrap(b,period),seed);return lerp(lerp(h(i,j),h(i+1,j),u),lerp(h(i,j+1),h(i+1,j+1),u),v);}
export function createVolumeMaterialPixels(size=256,seed=7){
 const out=new Uint8Array(size*size*4),value=new Float32Array(size*size);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const broad=periodicNoise(x,y,size,8,seed),mid=periodicNoise(x,y,size,24,seed^0x2a03),fine=periodicNoise(x,y,size,64,seed^0x7119),grain=hash(x,y,seed^0x64ca);
  value[y*size+x]=128+(broad-.5)*24+(mid-.5)*17+(fine-.5)*13+(grain-.5)*8;
 }
 const mark=(x,y,v)=>{const i=wrap(y,size)*size+wrap(x,size);value[i]+=v;};
 // Irregular short shale lip and its lighter edge, world-repeat safe.
 for(let k=0;k<220;k++){
  const x=Math.floor(hash(k,1,seed)*size),y=Math.floor(hash(k,2,seed)*size),len=3+Math.floor(hash(k,3,seed)*9),angle=(hash(k,4,seed)-.5)*1.6;
  for(let i=0;i<len;i++){if(hash(k,i+16,seed)<.13)continue;const X=x+i,Y=y+Math.round(Math.sin(i*.65+k)*.5+i*angle);mark(X,Y,-21);mark(X,Y-1,12);}
 }
 // Small embedded angular rock facets, not floating stones or square stamps.
 for(let k=0;k<290;k++){
  const x=Math.floor(hash(k,41,seed)*size),y=Math.floor(hash(k,42,seed)*size),r=1+Math.floor(hash(k,43,seed)*3);
  for(let j=-r;j<=r;j++)for(let i=-r;i<=r;i++){
   if(Math.abs(i)+Math.abs(j)>r+hash(k,i*13+j+60,seed))continue;
   mark(x+i,y+j,j<0?15:i>0?-13:3);
  }
  mark(x,y-r,22);mark(x+r,y+1,-22);
 }
 for(let i=0;i<value.length;i++){const n=Math.round(Math.max(60,Math.min(204,value[i])));out[i*4]=n;out[i*4+1]=n;out[i*4+2]=n;out[i*4+3]=255;}
 return out;
}
