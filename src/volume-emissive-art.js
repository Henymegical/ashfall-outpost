// Build a small, premultiplied two-scale bloom from the actual bright pixels
// of an immutable pixel-art sprite. The source centroid is measured, not a
// guessed circle a fixed distance above the placement cell.
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
// Three sliding box passes approximate a Gaussian at constant per-pixel
// cost. Generating new flora variants cannot create a large convolution
// spike when the player zooms out or rotates through untouched territory.
function blurred(source,w,h,sigma){
 const count=3,ideal=Math.sqrt(12*sigma*sigma/count+1);let lower=Math.floor(ideal);if(lower%2===0)lower--;const upper=lower+2,small=Math.round((12*sigma*sigma-count*lower*lower-4*count*lower-3*count)/(-4*lower-4));
 let input=source;const temp=new Float32Array(source.length),out=new Float32Array(source.length);
 for(let pass=0;pass<count;pass++){
  const size=pass<small?lower:upper,r=(size-1)/2;if(r<=0)continue;
  for(let y=0;y<h;y++)for(let c=0;c<4;c++){let sum=0;const offset=y*w*4+c;for(let x=0;x<=r&&x<w;x++)sum+=input[offset+x*4];for(let x=0;x<w;x++){temp[offset+x*4]=sum/size;const add=x+r+1,sub=x-r;if(add<w)sum+=input[offset+add*4];if(sub>=0)sum-=input[offset+sub*4];}}
  for(let x=0;x<w;x++)for(let c=0;c<4;c++){let sum=0;const offset=x*4+c,stride=w*4;for(let y=0;y<=r&&y<h;y++)sum+=temp[offset+y*stride];for(let y=0;y<h;y++){out[offset+y*stride]=sum/size;const add=y+r+1,sub=y-r;if(add<h)sum+=temp[offset+add*stride];if(sub>=0)sum-=temp[offset+sub*stride];}}
  input=out;
 }
 return input;
}
export function volumeEmissionArt(rgba,width,height,{pad=13,threshold=.57}={}){
 const w=width+2*pad,h=height+2*pad,base=new Float32Array(w*h*4);let energy=0,rx=0,ry=0,cr=0,cg=0,cb=0;
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const i=(y*width+x)*4,r=rgba[i]/255,g=rgba[i+1]/255,b=rgba[i+2]/255,a=rgba[i+3]/255,l=.2126*r+.7152*g+.0722*b;
  const e=smooth((l-threshold)/(.92-threshold))*a;if(e<.002)continue;const j=((y+pad)*w+x+pad)*4;base[j]=r*e;base[j+1]=g*e;base[j+2]=b*e;base[j+3]=e;energy+=e;rx+=(x+.5)*e;ry+=(y+.5)*e;cr+=r*e;cg+=g*e;cb+=b*e;
 }
 if(energy<.001)return {width:w,height:h,pad,rgba:new Uint8ClampedArray(w*h*4),color:0x9bc7df,centroid:[width/2,height/2],energy:0};
 const near=blurred(base,w,h,1.25),far=blurred(base,w,h,3.8),data=new Uint8ClampedArray(w*h*4);
 for(let i=0;i<data.length;i+=4){const a=near[i+3]*1.7+far[i+3]*2.05;if(a<.001)continue;data[i]=255*(near[i]*1.7+far[i]*2.05)/a;data[i+1]=255*(near[i+1]*1.7+far[i+1]*2.05)/a;data[i+2]=255*(near[i+2]*1.7+far[i+2]*2.05)/a;data[i+3]=Math.min(.83,a)*255;}
 const color=(Math.round(cr/energy*255)<<16)|(Math.round(cg/energy*255)<<8)|Math.round(cb/energy*255);
 return {width:w,height:h,pad,rgba:data,color,centroid:[rx/energy,ry/energy],energy};
}
