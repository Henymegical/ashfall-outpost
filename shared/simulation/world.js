import {volumeGridToRadial,volumeDistanceToFootprint} from './volume-grid.js';
import {emptyMaterials} from './materials.js';
export const CELL=32,PLAYER_SCALE=.75,CORE_HEALTH=150;
export const createBag=()=>({...emptyMaterials(),ore:4});
export const naturalResources={tree:{hp:2,height:54,resource:'fiber'},rock:{hp:3,height:24,resource:'stone'},crystal:{hp:3,height:35,resource:'crystal'}};
export function randomSource(seed) {
 let state=seed;
 return ()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
}
export function distanceToProp(position,prop){
 const physical=position.volumeActor?.position??volumeGridToRadial(position.x,position.y);
 return physical?volumeDistanceToFootprint(physical,prop):Infinity;
}
export const propId=prop=>`${prop.kind}:${prop.x},${prop.y}`;
