import {PixelBrush} from './pixel-brush.js';
import {lightPool} from './atmosphere.js';
import {projectSurface} from '../shared/simulation/terrain.js';
import {cameraSettings} from './projection.js';
const palette={grove:[0xb39168,0xffdaa4],basalt:[0xb48463,0xe8c999],shard:[0xa587cb,0xe2c7ff],basin:[0x779f99,0xb6e5d7],spire:[0x9ca5c3,0xe6e1ff],marsh:[0x7d9679,0xc0e5a0]};
// Small native resource formations, anchored at their actual contact points.
// A single cached graphics object and compact source per discoverable site.
export function paintFieldFinds(scene,finds=[]){
 scene.fieldFindViews??=new Map();
 for(const find of finds){
  let item=scene.fieldFindViews.get(find.id);
  if(!item?.view?.scene){
   const view=scene.add.graphics(),[base,highlight]=palette[find.kind]??palette.basin,g=new PixelBrush(view);
   const shape=(c,pts)=>g.fillStyle(c).fillPoints(pts.map(([x,y])=>({x,y})));
   g.fillStyle(0x161b23,.36).fillEllipse(1,1,25,11);
   shape(0x272d36,[[-12,0],[-8,-7],[4,-9],[12,-2],[10,3],[-5,4]]);
   shape(0x65545b,[[-9,-1],[-5,-6],[3,-7],[7,0],[-2,2]]);
   for(const [x,y,z] of [[-5,-3,10],[2,-6,16],[7,-2,8]]){
    shape(0x272431,[[x-4,y],[x-3,y-z*.7],[x+1,y-z],[x+5,y-z*.3],[x+3,y+1]]);
    shape(base,[[x-3,y],[x-2,y-z*.65],[x+1,y-z+1],[x+3,y-z*.3],[x+1,y+1]]);
    g.lineStyle(1.6,highlight,.86).lineBetween(x+1,y-z+1,x,y-z*.4);
   }
   const light=lightPool(scene,0,0,26,22,highlight,.28,0,'source');item={view,light,yaw:NaN,visible:null};scene.fieldFindViews.set(find.id,item);
  }
  const visible=!find.collected;
  if(item.visible!==visible){item.visible=visible;item.view.setVisible(visible);item.light.setLightActive(visible);}
  if(visible&&item.yaw!==cameraSettings.yaw){
   item.yaw=cameraSettings.yaw;const p=projectSurface(find.x,find.y);item.view.setPosition(p.x,p.y).setDepth(10000+p.y+.05);item.light.setPosition(p.x+1,p.y-10).setDepth(item.view.depth+.08);
  }
 }
}
