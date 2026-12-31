import {activeTerrain,projectSurface} from '../shared/simulation/terrain.js';
import {project} from './projection.js';

// The surrounding objects never become a different map at the mouth.
// Snapshot the actual visible surface sprites (texture + physical position)
// once, not copied gameplay state. The bounded render proxies stay in the
// overlapping camera region as the roof closes, and work in all four yaws.
export function captureSurfaceApron(scene){
 const mouth=activeTerrain.mouth,ax=mouth.x+mouth.w/2,ay=mouth.y+mouth.h;
 const props=scene.props??[];
 return props.filter(p=>p.view?.scene&&p.view.texture?.key&&p.kind!=='deposit'&&p.kind!=='cave'&&p.kind!=='belt'&&p.hp!==0&&Math.hypot(p.x+p.w/2-ax,p.y+p.h/2-ay)<460)
  .sort((a,b)=>Math.hypot(a.x-ax,a.y-ay)-Math.hypot(b.x-ax,b.y-ay)).slice(0,48).map(p=>({
    x:p.x+p.w/2,y:p.y+p.h/2,key:p.view.texture.key,frame:p.view.frame?.name,scaleX:p.view.scaleX,scaleY:p.view.scaleY,
    originX:p.view.originX,originY:p.view.originY,depthOffset:(p.front??p.view.y)-p.view.y,alpha:p.view.alpha??1,
  }));
}
export function attachSurfaceApron(scene,records,offset){
 if(!offset||!records?.length)return [];
 const views=[];
 for(const p of records){
  if(!scene.textures.exists(p.key))continue;
  const image=scene.add.image(0,0,p.key,p.frame).setScale(p.scaleX,p.scaleY).setOrigin(p.originX,p.originY).setName('adjoining-surface-plant');
  image.orbitAnchor=()=>{const v=projectSurface(p.x,p.y),translate=project(offset.x,offset.y);image.setPosition(v.x-translate.x,v.y-translate.y+offset.z).setDepth(10000+v.y-translate.y+offset.z+p.depthOffset);};
  image.orbitAnchor();views.push({image,alpha:p.alpha});
 }
 return views;
}
export function updateSurfaceApron(scene,p){
 if(!scene.surfaceApronProps?.length||!p||!scene.layout?.passage)return;
 const distance=scene.layout.upper.y-12-p.y,amount=Math.max(0,Math.min(1,(distance-50)/220)),fade=1-amount*amount*(3-2*amount);
 for(const {image,alpha} of scene.surfaceApronProps)if(image.scene){image.setVisible(fade>.01);image.setAlpha(fade*alpha);}
}
