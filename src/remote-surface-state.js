import {activeTerrain} from '../shared/simulation/terrain.js';
import {createRemoteWorld,reconcileRemoteWorld,remoteSavedState,activeRemoteHazards} from '../shared/simulation/remote-world.js';
import {registerPropIndex,invalidatePropIndex} from '../shared/simulation/prop-index.js';
import {naturalResources,propId} from '../shared/simulation/world.js';

function retire(scene,props){
 if(scene.farPropStream?.retire)scene.farPropStream.retire(props);
 else for(const p of props)if(p.view?.scene){p.view.destroy();p.view=null;p.crystalLight=null;}
}
export function initSoloRemoteSurface(scene,saved){
 scene.remoteWorld=createRemoteWorld(activeTerrain,saved?.remoteState??{});
 advanceSoloRemoteSurface(scene,false);
}
export function advanceSoloRemoteSurface(scene,away){
 if(!scene.remoteWorld||!activeTerrain.remoteDeposits?.length)return false;
 const points=[...scene.units,...(scene.enemies??[])];if(!away)points.push(scene.position);
 const {added,removed,changed}=reconcileRemoteWorld(scene.remoteWorld,points);if(!changed)return false;
 if(removed.length){
  const gone=new Set(removed);retire(scene,removed);scene.props=registerPropIndex(scene.props.filter(p=>!gone.has(p)));scene.oreCells=scene.oreCells.filter(p=>!gone.has(p));
 }
 for(const p of added){
  if(p.kind==='deposit'){scene.props.push(p);scene.oreCells.push(p);}
  else if(p.hp>0)scene.props.push(p);
 }
 invalidatePropIndex(scene.props);scene.farPropStream?.invalidate?.();scene.surfaceHazards=[...(scene.baseSurfaceHazards??[]),...activeRemoteHazards(scene.remoteWorld)];return true;
}
export function initClientRemoteSurface(scene){
 scene.remoteWorld=createRemoteWorld(activeTerrain);return advanceClientRemoteSurface(scene);
}
export function advanceClientRemoteSurface(scene){
 if(!scene.remoteWorld||!activeTerrain.remoteDeposits?.length)return false;
 const points=[scene.position,scene.motion?.position],{added,removed,changed}=reconcileRemoteWorld(scene.remoteWorld,points);if(!changed)return false;
 if(removed.length){
  const gone=new Set(removed);retire(scene,removed);scene.oreCells=scene.oreCells.filter(p=>!gone.has(p));
  for(const p of removed)if(scene.staticProps.get(propId(p))===p)scene.staticProps.delete(propId(p));
 }
 for(const p of added){
  const id=propId(p);
  if(p.kind==='deposit'){p.reserve=scene.snapshot?.reserves?.[id]??48;scene.oreCells.push(p);}
  else p.hp=scene.snapshot?.natural?.[id]?.hp??naturalResources[p.kind].hp;
  scene.staticProps.set(id,p);
 }
 scene.farPropStream?.invalidate?.();scene.surfacePropsDirty=true;return true;
}
export {remoteSavedState};
