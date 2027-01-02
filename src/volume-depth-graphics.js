import {ensureVolumeFogPipeline} from './volume-fog-pipeline.js';
import {encodeVolumeGraphicsDepth,createVolumeSurfaceDepthProjector,createVolumeFaunaDepthProjector,createVolumeHumanDepthProjector} from './volume-surface-depth.js';
import {vnorm} from '../shared/simulation/planet-volume.js';
// Dynamic PixelBrush actors remain Graphics, rebuilt from their live pose.
// The shared terrain depth prepass gives their geometry a real occlusion
// plane without turning the body into an atlas image or a 3D actor mesh.
export function bindVolumeSurfaceDepthGraphics(view,state,point,projection,normal=vnorm(point),bodyRadius=0){
 if(!view?.scene||!projection)return;view.volumeDepthGraphicsInput={point,projection,normal,bodyRadius};
 if(view.volumeDepthGraphicsBound)return;const pipe=ensureVolumeFogPipeline(view);if(!pipe)return;
 view.volumeDepthGraphicsBound=true;const original=view.renderWebGL;
 view.renderWebGL=(r,src,camera,parentMatrix)=>{
  const input=src.volumeDepthGraphicsInput,c=state.camera;
  if(!state.surfaceDepthReady||!input||!c||src.alpha<=0||parentMatrix){return original.call(src,r,src,camera,parentMatrix);}
  const m=camera.matrix,ox=src.x-camera.scrollX*(src.scrollFactorX??1),oy=src.y-camera.scrollY*(src.scrollFactorY??1),cx=m.getX(ox,oy),cy=m.getY(ox,oy),det=m.a*m.d-m.b*m.c,scale=Math.max(.001,input.projection.scale);
  if(Math.abs(det)<.00001)return original.call(src,r,src,camera,parentMatrix);
  const depth=src.volumeHumanPose?createVolumeHumanDepthProjector(c,input.point,input.normal,input.bodyRadius):input.bodyRadius>0?createVolumeFaunaDepthProjector(c,input.point,input.normal,input.bodyRadius):createVolumeSurfaceDepthProjector(c,input.point,input.normal);
  pipe.depthGraphicsInput=(x,y)=>{const dx=x-cx,dy=y-cy,localX=(m.d*dx-m.c*dy)/det/scale,localY=(-m.b*dx+m.a*dy)/det/scale;return encodeVolumeGraphicsDepth(c,depth(localX,localY));};
  try{return original.call(src,r,src,camera,parentMatrix);}finally{pipe.depthGraphicsInput=null;}
 };
}
