import {surfaceLine,worldWidth,worldHeight} from '../shared/simulation/terrain.js';
import {groundViewRadius} from './surface-chunks.js';
export function buildGridBounds(position,width,height,radius,cell=32,quantum=256){
 const x=Math.floor(position.x/quantum)*quantum,y=Math.floor(position.y/quantum)*quantum,pad=Math.ceil((radius+quantum)/cell)*cell;
 return {left:Math.max(0,x-pad),right:Math.min(width,x+pad+quantum),top:Math.max(0,y-pad),bottom:Math.min(height,y+pad+quantum)};
}
export function refreshSurfaceGrid(scene,grid=scene.grid,force=false){
 if(!grid?.visible||!scene.position)return;
 const camera=scene.cameras.main,p=scene.motion?.position??scene.position,r=groundViewRadius(camera.width,camera.height,Math.min(camera.zoom,scene.zoom??camera.zoom));
 const {left,right,top,bottom}=buildGridBounds(p,worldWidth,worldHeight,r);
 const key=[left,right,top,bottom,scene.viewAngle].join(':');
 if(!force&&!grid.surfaceYawDirty&&grid.surfaceGridKey===key)return;
 grid.surfaceGridKey=key;grid.surfaceYawDirty=false;
 grid.clear().lineStyle(1,0xc997ae,.15);
 for(let x=left;x<=right;x+=32)grid.strokePoints(surfaceLine(x,top,x,bottom),false);
 for(let y=top;y<=bottom;y+=32)grid.strokePoints(surfaceLine(left,y,right,y),false);
}
