import {createVolumeFaunaPoseView} from './volume-fauna-pose.js';
import {bindVolumeSurfaceDepthSprite} from './volume-surface-depth.js';
import {bindVolumeSurfaceDepthGraphics} from './volume-depth-graphics.js';
import {applyVolumeGraphicsFog} from './volume-distance-fog.js';
import {applyVolumeImageFog} from './volume-fog-pipeline.js';
import {VOLUME_PLAYER_RADIUS} from '../shared/simulation/planet-volume-player.js';
import {vnorm} from '../shared/simulation/planet-volume.js';
// The explorer uses the exact same procedural pose, painted into a tiny
// coherent texture before the terrain-depth test, not independently
// interleaved Graphics scanlines. The physical collision is unchanged.
export function createVolumeHumanPoseView(scene){const view=createVolumeFaunaPoseView(scene,'human');view.volumeHumanPose=true;return view;}
export function prepareVolumeHumanPose(view,fog=0){applyVolumeGraphicsFog(view,fog);}
export function finishVolumeHumanPose(view,state,position,q,depth){
 view.setVisible(true).setScale(q.scale*(view.volumeFaunaPixelStep??1)).setDepth(depth);if(view.volumeLocalPlayer){const coverage=q.scale*36/Math.max(1,state.camera?.height??800),t=Math.max(0,Math.min(1,(coverage-.30)/.55));view.setAlpha(state.camera?.physicalDolly?1-.90*t*t*(3-2*t):1);}view.volumePhysicalScale=q.scale;
 if(view.uploadFaunaPose){
  view.uploadFaunaPose();applyVolumeImageFog(view,0);
  bindVolumeSurfaceDepthSprite(view,state,position,vnorm(position),q,VOLUME_PLAYER_RADIUS);
 }else bindVolumeSurfaceDepthGraphics(view,state,position,q,vnorm(position),VOLUME_PLAYER_RADIUS);
}
export function hideVolumeHumanPose(view){view.setVisible(false);view.volumeSurfaceDepthInput=null;view.volumeDepthGraphicsInput=null;}
