import {basis,BASE_YAW,cameraSettings} from './projection.js';

// Invert the original baked isometric view into local ground coordinates.
// Each ore cell keeps its original texture; neighbouring cells all share
// one world-plane transform rather than facing the screen independently.
export function decalCorners(left,top,width,height,yaw=BASE_YAW){
  const {c,s,tilt}=basis(yaw);
  return [[0,0],[1,0],[0,1],[1,1]].map(([u,v])=>{
    const px=left+u*width,py=(top+v*height)/tilt;
    return {x:px*c+py*s,y:py*c-px*s,u,v};
  });
}
export function decalProjection(corners,yaw=cameraSettings.yaw){
  const {c,s,tilt}=basis(yaw);
  return corners.map(p=>({x:p.x*c-p.y*s,y:(p.x*s+p.y*c)*tilt,u:p.u,v:p.v}));
}
const faces=[[0,1,3],[0,3,2]];
export function groundDecal(image,yaw=BASE_YAW){
  const corners=decalCorners(-image.displayOriginX*image.scaleX,-image.displayOriginY*image.scaleY,
    image.displayWidth,image.displayHeight,yaw);
  const baseScaleX=image.scaleX,baseScaleY=image.scaleY;
  let angle=null,projected=null;
  function screen(src,camera){
    if(angle!==cameraSettings.yaw){angle=cameraSettings.yaw;projected=decalProjection(corners,angle);}
    const m=camera.matrix,ox=src.x-camera.scrollX,oy=src.y-camera.scrollY,sx=src.scaleX/baseScaleX,sy=src.scaleY/baseScaleY;
    return projected.map(p=>({x:m.getX(ox+p.x*sx,oy+p.y*sy),y:m.getY(ox+p.x*sx,oy+p.y*sy),u:p.u,v:p.v}));
  }
  image.renderWebGL=(renderer,src,camera)=>{
    if(src.alpha<=0)return;
    const points=screen(src,camera);
    const alpha=Math.max(0,Math.min(1,src.alpha*(camera.alpha??1)));
    const tint=(((alpha*255|0)<<24)|0xffffff)>>>0;
    const pipe=renderer.pipelines.set(src.pipeline,src);
    let unit=pipe.setGameObject(src);
    if(pipe.shouldFlush(6)){pipe.flush();unit=pipe.setGameObject(src);}
    for(const face of faces)for(const i of face){
      const p=points[i];pipe.batchVert(p.x,p.y,p.u,p.v,unit,0,tint);
    }
    camera.addToRenderList?.(src);
  };
  image.renderCanvas=(renderer,src,camera)=>{
    if(src.alpha<=0)return;
    const [a,b,c]=screen(src,camera),ctx=renderer.currentContext,source=src.texture.getSourceImage();
    ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=src.alpha*(camera.alpha??1);
    ctx.transform((b.x-a.x)/source.width,(b.y-a.y)/source.width,(c.x-a.x)/source.height,(c.y-a.y)/source.height,a.x,a.y);
    ctx.drawImage(source,0,0);ctx.restore();
    camera.addToRenderList?.(src);
  };
  return image;
}
