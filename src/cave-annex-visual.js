import {annexAt,annexDiscovered} from '../shared/simulation/cave-annexes.js';
// Graphics, glow pools and animated creatures remain allocated but invisible
// until there is a real excavated connection. No free reveal or collision
// mutation comes from an Art-layer operation.
export function bindAnnexArt(scene,view,point,lights=[]){
 const a=annexAt(scene.layout,point);if(!a)return;
 view.annexId=a.id;view.annexLights=lights;
 const visible=annexDiscovered(scene.layout,a);view.setVisible(visible);for(const l of lights)l?.setLightActive(visible);
}
export function refreshAnnexArt(scene){
 const layout=scene.layout;if(!layout?.annexes?.length)return;
 const active=scene.snapshot?new Set(scene.snapshot.cave.veins.map(v=>v.id)):null;
 for(const view of scene.caveDecor??[]){if(!view.annexId)continue;const a=layout.annexes.find(a=>a.id===view.annexId),visible=annexDiscovered(layout,a);view.setVisible(visible);for(const l of view.annexLights??[])l?.setLightActive(visible);}
 for(const v of scene.veins??[]){if(!v.view?.annexId)continue;const a=layout.annexes.find(a=>a.id===v.view.annexId),visible=(!active||active.has(v.id))&&annexDiscovered(layout,a);v.view.setVisible(visible);v.glow?.setLightActive(visible);v.source?.setLightActive(visible);}
}
