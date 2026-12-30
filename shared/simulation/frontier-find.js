import {canStand} from './world.js';
const TYPES={
 grove:{name:'Светящаяся смола',resource:'fiber',quantity:4},
 basalt:{name:'Осколок древнего сланца',resource:'stone',quantity:4},
 shard:{name:'Кварцевый нарост',resource:'crystal',quantity:1},
 basin:{name:'Редкая порода из низины',resource:'ore',quantity:4},
 spire:{name:'Кварцевая сердцевина стеклянной башни',resource:'crystal',quantity:3},
 marsh:{name:'Плотный мешок пылевой ткани',resource:'membrane',quantity:4},
};
export const FIELD_FIND_RANGE=52;
export function fieldFinds(terrain,initialProps,collected=[]){
 const taken=new Set(collected),result=[];
 for(const [i,site] of (terrain.frontier?.sites??[]).filter(s=>!s.remote).entries()){
  const type=TYPES[site.kind];if(!type)continue;
  let point=null;
  // Fixed candidates, not random restarts. Determine once from original
  // geography so mining or a reload cannot move the collectible.
  for(let n=0;n<40;n++){
   const a=(i*.997+n*2.399963),r=40+Math.floor(n/8)*22;
   const p={x:Math.round(site.x+Math.cos(a)*r),y:Math.round(site.y+Math.sin(a)*r)};
   if(canStand(p.x,p.y,initialProps,24)&&result.every(v=>Math.hypot(v.x-p.x,v.y-p.y)>60)){point=p;break;}
  }
  if(!point)continue;
  const id=site.id+':find';result.push({id,site:site.id,kind:site.kind,...point,...type,collected:taken.has(id)});
 }
 return result;
}
export function nearbyFieldFind(finds,position){
 return finds?.filter(f=>!f.collected&&Math.hypot(f.x-position.x,f.y-position.y)<FIELD_FIND_RANGE).sort((a,b)=>Math.hypot(a.x-position.x,a.y-position.y)-Math.hypot(b.x-position.x,b.y-position.y))[0]??null;
}
export function collectFieldFind(finds,player,targetId){
 if(player.zone&&player.zone!=='surface')return {error:'wrong-zone'};
 const find=finds?.find(f=>f.id===targetId);
 if(!find||find.collected)return {error:'find-unavailable'};
 if(Math.hypot(find.x-player.x,find.y-player.y)>=FIELD_FIND_RANGE)return {error:'out-of-range'};
 if(!player.bag)return {error:'unavailable'};
 find.collected=true;player.bag[find.resource]=(player.bag[find.resource]??0)+find.quantity;
 return {error:null,moved:find.quantity};
}
