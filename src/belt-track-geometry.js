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
