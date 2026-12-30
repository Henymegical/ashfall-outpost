// Screen-plane culling with a generous margin for tall art and camera
// movement. The scene anchor is more current than Camera.midPoint during orbit.
export function nearCamera(scene,x,y,margin=180){
 const c=scene.cameras?.main;if(!c)return true;
 const f=scene.cameraAnchor??c.midPoint;
 if(!f||!(c.zoom>0))return true;
 return Math.abs(x-f.x)<c.width/(2*c.zoom)+margin&&Math.abs(y-f.y)<c.height/(2*c.zoom)+margin;
}
