import {VOLUME_PLAYER_HEIGHT} from '../shared/simulation/planet-volume-player.js';
import {vnorm,vadd,vscale,vsub,vlength,vdot} from '../shared/simulation/planet-volume.js';
import {projectPlanetPoint} from '../shared/simulation/planet-camera.js';
// A camera-facing human is a single upright physical body. Its size must
// be taken at the torso plane, not at a foot that can cross the eye plane
// when the physical camera is only a few units away and looks up/down.
// Keep the original surface pose and the real feet landing point whenever
// the foot ray is well-conditioned; the close view uses the same body's
// central projected plane, never a separate avatar-only scale multiplier.
export function projectVolumeHumanPose(camera,feet,local=false){
 const foot=projectPlanetPoint(camera,feet);if(!camera.physicalDolly)return foot;
 const up=vnorm(feet),naturalCenter=vadd(feet,vscale(up,VOLUME_PLAYER_HEIGHT*.5));
 const center=local&&camera.target&&vlength(vsub(camera.target,feet))<=VOLUME_PLAYER_HEIGHT+4?camera.target:naturalCenter;
 const q=projectPlanetPoint(camera,center);if(!q)return foot;
 const h=Math.max(0,Math.min(VOLUME_PLAYER_HEIGHT,vdot(vsub(center,feet),up))),ratio=foot?foot.z/Math.max(.001,q.z):0;
 const t=Math.max(0,Math.min(1,(ratio-.35)/.45)),mix=t*t*(3-2*t);
 const anchorY=q.y+h*q.scale;
 return {...q,x:foot?q.x+(foot.x-q.x)*mix:q.x,y:foot?anchorY+(foot.y-anchorY)*mix:anchorY};
}
