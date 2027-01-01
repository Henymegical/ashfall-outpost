// A direct belt's physical placement and tangent axes are independent of
// the camera. Keep the exact sampled geometry until terrain or unit
// placement changes. Camera projection, fog, visibility, cargo and
// animation remain live; no angle or position quantization is used.
export const createVolumeBeltPoseCache=()=>({worldHits:0,worldMisses:0});
export function beginVolumeBeltPoseFrame(cache){cache.worldHits=0;cache.worldMisses=0;}
export function reusableVolumeBeltWorldPose(p,revision){
 const c=p.volumeBeltWorldPose;
 return c&&c.revision===revision&&c.x===p.x&&c.y===p.y&&c.w===p.w&&c.h===p.h&&c.point&&c.axes?c:null;
}
export function rememberVolumeBeltWorldPose(p,revision,point,axes){
 const c=p.volumeBeltWorldPose??={};c.revision=revision;c.x=p.x;c.y=p.y;c.w=p.w;c.h=p.h;c.point=point;c.axes=axes;return c;
}
