import {cameraSettings,project,basis} from './projection.js';
import {terrainHeight} from '../shared/simulation/terrain.js';

// Material coordinates stay on the original 32-unit triangles. Only their
// screen vertices change during orbit. All relief UVs use the flat material plane.
export function groundMesh(image,width,height,relief,origin={x:0,y:0},{padding,seams=[],worldOffset={x:0,y:0,z:0}}={}){
  const ox=image.x-image.displayOriginX*image.scaleX,oy=image.y-image.displayOriginY*image.scaleY;
  const pad=padding??(relief?.height?384:0);
  width+=2*pad;height+=2*pad;
  // Insert the same five transverse samples and grade rows on both
  // meshes. Preserve every original grid line and material coordinate.
  function axis(key,size){
    const start=origin[key]-pad,count=relief?Math.ceil(size/32):1;
    const values=Array.from({length:count+1},(_,i)=>start+i*size/count);
    for(const seam of seams)if(seam){
      for(const delta of key==='x'?[-21,-10,0,10,21]:[-6,0,6]){
        const v=seam[key]+delta;
        if(v>start&&v<start+size)values.push(v);
      }
    }
    return [...new Set(values)].sort((a,b)=>a-b);
  }
  const xs=axis('x',width),ys=axis('y',height);
  const nodes=[],chunks=[],cols=xs.length-1,rows=ys.length-1;
  for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
    const x=xs[i],y=ys[j],z=relief?(relief.height??terrainHeight)(x,y):0,p=project(x,y);
    nodes.push({x,y,z,u:(p.x-ox)/image.displayWidth,v:(p.y-oy)/image.displayHeight});

  }
  // Build 8x8-cell chunks once, then cull them before transforming any
  // screen vertices. The old renderer visited every world face every frame.
  const span=8;
  for(let j=0;j<rows;j+=span)for(let i=0;i<cols;i+=span){
    const faces=[],list=[];
    for(let y=j;y<=Math.min(rows,j+span);y++)for(let x=i;x<=Math.min(cols,i+span);x++){
      const n=y*(cols+1)+x;list.push(nodes[n]);
      if(x>i&&y>j){const a=n-cols-2,b=n-cols-1,d=n-1;faces.push([nodes[a],nodes[b],nodes[n]],[nodes[a],nodes[n],nodes[d]]);}
    }
    chunks.push({faces,list});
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
  // A streamed mesh can participate in either adjacent camera chart.
  // Its vertices, material and UVs stay allocated until the stream retires it.
  image.relocateGround=offset=>{worldOffset=offset;angle=undefined;};
  image.groundCoverage=(fn)=>{
    for(const n of nodes)n.coverage=fn?Math.min(1,Math.max(0,fn(n.x,n.y))):1;
  };
  function refresh(){
    if(angle===cameraSettings.yaw)return;
    angle=cameraSettings.yaw;
    const {c,s,tilt}=basis(),shiftX=worldOffset.x*c-worldOffset.y*s,shiftY=(worldOffset.x*s+worldOffset.y*c)*tilt-worldOffset.z;
    for(const n of nodes){
      n.px=n.x*c-n.y*s+shiftX;n.py=(n.x*s+n.y*c)*tilt-n.z+shiftY;
    }
    for(const chunk of chunks){
      let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
      for(const n of chunk.list){left=Math.min(left,n.px);right=Math.max(right,n.px);top=Math.min(top,n.py);bottom=Math.max(bottom,n.py);}
      Object.assign(chunk,{left,top,right,bottom});
    }
  }
  let frame=0;
  function draw(camera,emit){
    refresh();frame++;
    const m=camera.matrix,sx=camera.scrollX,sy=camera.scrollY,w=camera.width,h=camera.height;
    for(const chunk of chunks){
      const x0=chunk.left-sx,x1=chunk.right-sx,y0=chunk.top-sy,y1=chunk.bottom-sy;
      const a=m.getX(x0,y0),b=m.getX(x1,y0),c=m.getX(x1,y1),d=m.getX(x0,y1);
      const e=m.getY(x0,y0),f=m.getY(x1,y0),g=m.getY(x1,y1),k=m.getY(x0,y1);
      if(Math.max(a,b,c,d)<0||Math.min(a,b,c,d)>w||Math.max(e,f,g,k)<0||Math.min(e,f,g,k)>h)continue;
      for(const n of chunk.list){
        if(n.frame===frame)continue;
        const x=n.px-sx,y=n.py-sy;n.sx=m.getX(x,y);n.sy=m.getY(x,y);n.frame=frame;
      }
      for(const face of chunk.faces){
        const [a,b,c]=face;
        if(Math.max(a.sx,b.sx,c.sx)<0||Math.min(a.sx,b.sx,c.sx)>w||
          Math.max(a.sy,b.sy,c.sy)<0||Math.min(a.sy,b.sy,c.sy)>h)continue;
        if(a.coverage===0&&b.coverage===0&&c.coverage===0)continue;
        emit(face);
      }
    }
  }
  image.renderWebGL=(renderer,src,camera)=>{
    const pipe=renderer.pipelines.set(src.pipeline,src);
    let unit=pipe.setGameObject(src);
    draw(camera,face=>{
      if(pipe.shouldFlush(3)){pipe.flush();unit=pipe.setGameObject(src);}
      for(const v of face){
        const alpha=Math.round(255*(v.coverage??1)*src.alpha);
        pipe.batchVert(v.sx,v.sy,v.u,v.v,unit,0,alpha*0x01010101);
      }
    });
  };
  image.renderCanvas=(renderer,src,camera)=>{
    const ctx=renderer.currentContext,source=src.texture.getSourceImage();
    draw(camera,([a,b,c])=>{
      const u=b.u-a.u,v=b.v-a.v,w=c.u-a.u,t=c.v-a.v,det=u*t-v*w;
      const dx=b.sx-a.sx,dy=b.sy-a.sy,ex=c.sx-a.sx,ey=c.sy-a.sy;
      ctx.save();ctx.globalAlpha=src.alpha*((a.coverage??1)+(b.coverage??1)+(c.coverage??1))/3;ctx.setTransform(1,0,0,1,0,0);
      ctx.beginPath();ctx.moveTo(a.sx,a.sy);ctx.lineTo(b.sx,b.sy);ctx.lineTo(c.sx,c.sy);ctx.closePath();ctx.clip();
      ctx.transform((dx*t-ex*v)/det,(dy*t-ey*v)/det,(ex*u-dx*w)/det,(ey*u-dy*w)/det,a.sx,a.sy);
      ctx.drawImage(source,-a.u,-a.v,1,1);ctx.restore();
    });
  };
  return image;
}
