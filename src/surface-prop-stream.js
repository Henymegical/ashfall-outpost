import {isFarFrontier} from '../shared/simulation/geography.js';
import {groundViewRadius} from './surface-chunks.js';
const isNatural=p=>['rock','tree','crystal','deposit'].includes(p.kind);
export const isFarNatural=p=>isNatural(p)&&isFarFrontier(p.x,p.y);
const alive=p=>p.kind==='deposit'||p.hp>0;
const distance=(p,at)=>Math.hypot(Math.max(0,p.x-at.x,at.x-p.x-p.w),Math.max(0,p.y-at.y,at.y-p.y-p.h));
export function surfacePropChanges(props,position,radius){
 const load=[],unload=[];
 for(const p of props){
  if(!isFarNatural(p))continue;
  const d=distance(p,position);
  if(p.view?.scene){if(!alive(p)||d>radius+680)unload.push(p);}
  else if(alive(p)&&d<=radius+300)load.push(p);
 }
 return {load,unload};
}
// Only view lifetime changes: collision, mining, authoritative reserves and
// persistent IDs remain in the world's prop data even when art is unloaded.
export function initFarPropStream(scene,props,draw){
 scene.farPropStream?.dispose?.();
 let lastCell='',lastZoom=0,lastWidth=0,lastHeight=0,loaded=0;
 const discard=p=>{p.view?.destroy();p.view=null;p.crystalLight=null;loaded=Math.max(0,loaded-1);};
 const stream=()=>{
  if(scene.zone&&scene.zone!=='surface'||!scene.position)return;
  const at=scene.motion?.position??scene.position,camera=scene.cameras.main;
  const r=groundViewRadius(camera.width,camera.height,Math.min(camera.zoom,scene.zoom??camera.zoom)),cell=Math.floor(at.x/128)+':'+Math.floor(at.y/128),source=props();
  if(lastCell===cell&&Math.abs(lastZoom-r)<70&&lastWidth===camera.width&&lastHeight===camera.height)return;
  lastCell=cell;lastZoom=r;lastWidth=camera.width;lastHeight=camera.height;
  const {load,unload}=surfacePropChanges(source,at,r);
  for(const p of unload)discard(p);
  for(const p of load){draw(p);loaded++;if(p.kind==='deposit')p.view.setAlpha(p.reserve>0?.38+p.reserve/48*.62:0);}
 };
 const dispose=()=>{scene.events.off('preupdate',stream);scene.events.off('shutdown',dispose);for(const p of props())if(isFarNatural(p)&&p.view?.scene)discard(p);if(scene.farPropStream?.dispose===dispose)scene.farPropStream=null;};
 scene.farPropStream={dispose,invalidate(){lastCell='';},retire(props){for(const p of props)if(p.view?.scene)discard(p);lastCell='';},get loaded(){return loaded;}};scene.events.on('preupdate',stream);scene.events.once('shutdown',dispose);stream();
 return scene.farPropStream;
}
