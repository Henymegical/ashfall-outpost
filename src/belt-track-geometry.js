const axes=[[1,0],[0,1],[-1,0],[0,-1]];
// Same curve used by the original pixel painter and the new physical mesh.
export function beltTrackPoint(dir,inDir=dir,u=0,offset=0,z=4){
 const [dx,dy]=axes[dir], [ix,iy]=axes[inDir],curved=dx!==ix||dy!==iy;
 const angle=u*Math.PI/2,c=Math.cos(angle),s=Math.sin(angle);
 const x=curved?16*(-ix+dx-dx*c+ix*s):-16*ix+32*dx*u;
 const y=curved?16*(-iy+dy-dy*c+iy*s):-16*iy+32*dy*u;
 const vx=curved?ix*c+dx*s:dx,vy=curved?iy*c+dy*s:dy,len=Math.hypot(vx,vy)||1;
 return [x-vy/len*offset,y+vx/len*offset,z];
}
// Fixed-capacity interleaved position/RGBA buffer for seven animated slats.
// It is updated once per shared conveyor model/phase, not once per instance.
export const BELT_SLAT_VERTEX_FLOATS=22*7;
export function fillBeltSlatVertices(dir,inDir,phase,out=new Float32Array(BELT_SLAT_VERTEX_FLOATS)){
 let i=0;const line=(a,b,color)=>{const r=(color>>16&255)/255,g=(color>>8&255)/255,bl=(color&255)/255;for(const p of [a,b]){out[i++]=p[0];out[i++]=p[1];out[i++]=p[2];out[i++]=r;out[i++]=g;out[i++]=bl;out[i++]=1;}};
 for(let j=0;j<7;j++){const u=(j/7+phase)%1;line(beltTrackPoint(dir,inDir,u,-8.5,5),beltTrackPoint(dir,inDir,u,8.5,5),0x5f5960);if(j%2===0)line(beltTrackPoint(dir,inDir,u,-7,5.4),beltTrackPoint(dir,inDir,u,7,5.4),0x827575);}
 return out;
}
