import {cameraSettings,project} from './projection.js';
import {terrainHeight} from '../shared/simulation/terrain.js';

// Material coordinates stay on the original 32-unit triangles. Only their
// screen vertices change during orbit. Flat cavern floors need just two faces.
export function groundMesh(image,width,height,relief){
  const ox=image.x-image.displayOriginX*image.scaleX,oy=image.y-image.displayOriginY*image.scaleY;
  const nodes=[],faces=[],cols=relief?width/32:1,rows=relief?height/32:1;
  for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
    const x=i*width/cols,y=j*height/rows,z=relief?terrainHeight(x,y):0,p=project(x,y);
    nodes.push({x,y,z,u:(p.x-ox)/image.displayWidth,v:(p.y-z-oy)/image.displayHeight});
    if(i&&j){
      const c=nodes.length-1,d=c-1,b=c-cols-1,a=b-1;
      faces.push([nodes[a],nodes[b],nodes[c]],[nodes[a],nodes[c],nodes[d]]);
    }
  }
  // Expand the two cave triangles to the edges of the baked stone material.
  if(!relief){
    const {yaw}=cameraSettings,angle=yaw*Math.PI/180;
    nodes.forEach((v,i)=>{
      v.u=i%2;v.v=i>>1;
      const x=ox+v.u*image.displayWidth,y=(oy+v.v*image.displayHeight)*Math.SQRT2;
      v.x=x*Math.cos(angle)+y*Math.sin(angle);v.y=y*Math.cos(angle)-x*Math.sin(angle);
    });
  }
  image.setPosition(0,0).setOrigin(.5).setDisplaySize(12000,12000);
  let angle;
  function refresh(){
    if(angle===cameraSettings.yaw)return;
    angle=cameraSettings.yaw;
    for(const n of nodes){
      const p=project(n.x,n.y);
      n.px=p.x;n.py=p.y-n.z;
    }
  }
  function draw(camera,emit){
    refresh();
    const m=camera.matrix;
    for(const n of nodes){
      const x=n.px-camera.scrollX,y=n.py-camera.scrollY;
      n.sx=m.getX(x,y);n.sy=m.getY(x,y);
    }
    for(const face of faces){
      const [a,b,c]=face;
      if(Math.max(a.sx,b.sx,c.sx)<0||Math.min(a.sx,b.sx,c.sx)>camera.width||
        Math.max(a.sy,b.sy,c.sy)<0||Math.min(a.sy,b.sy,c.sy)>camera.height)continue;
      emit(face);
    }
  }
  image.renderWebGL=(renderer,src,camera)=>{
    const pipe=renderer.pipelines.set(src.pipeline,src);
    let unit=pipe.setGameObject(src);
    draw(camera,face=>{
      if(pipe.shouldFlush(3)){pipe.flush();unit=pipe.setGameObject(src);}
      for(const v of face)pipe.batchVert(v.sx,v.sy,v.u,v.v,unit,0,0xffffffff);
    });
  };
  image.renderCanvas=(renderer,src,camera)=>{
    const ctx=renderer.currentContext,source=src.texture.getSourceImage();
    draw(camera,([a,b,c])=>{
      const u=b.u-a.u,v=b.v-a.v,w=c.u-a.u,t=c.v-a.v,det=u*t-v*w;
      const dx=b.sx-a.sx,dy=b.sy-a.sy,ex=c.sx-a.sx,ey=c.sy-a.sy;
      ctx.save();ctx.setTransform(1,0,0,1,0,0);
      ctx.beginPath();ctx.moveTo(a.sx,a.sy);ctx.lineTo(b.sx,b.sy);ctx.lineTo(c.sx,c.sy);ctx.closePath();ctx.clip();
      ctx.transform((dx*t-ex*v)/det,(dy*t-ey*v)/det,(ex*u-dx*w)/det,(ey*u-dy*w)/det,a.sx,a.sy);
      ctx.drawImage(source,-a.u,-a.v,1,1);ctx.restore();
    });
  };
  return image;
}
