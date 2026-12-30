import {project,unproject} from './projection.js';
import {projectSurface,unprojectSurface,terrainLineClear} from './terrain.js';
import {naturalResources} from './world.js';

export function worldAim(point,cave=false){
  return {...(cave?cave.relief?.unproject??unproject:unprojectSurface)(point.x,point.y+9),world:true};
}

// One horizontal ray in simulation units. Camera yaw and height compression
// are used only for the cosmetic muzzle and tracer.
export function worldShot(player,aim,targets,weapon,time,layout=null){
  const dx=aim.x-player.x,dy=aim.y-player.y,length=Math.hypot(dx,dy);
  const directed=Number.isFinite(length)&&length>1e-6;
  const ux=directed?dx/length:0,uy=directed?dy/length:0;
  let distance=directed?weapon.range:0,enemy=null;
  if(layout){
    for(let d=3;d<=distance;d+=3){
      if(!layout.open(player.x+d*ux,player.y+d*uy,2)){distance=d-3;break;}
    }
  }
  for(const candidate of directed?targets:[]){
    const resource=naturalResources[candidate.kind];
    const center=resource?{x:candidate.x+candidate.w/2,y:candidate.y+candidate.h/2}:candidate;
    const x=center.x-player.x,y=center.y-player.y;
    const along=x*ux+y*uy,radius=resource?Math.max(11,Math.min(candidate.w,candidate.h)*.49):layout?(candidate.hitRadius??14):14;
    if(along<0||along>distance||Math.abs(x*uy-y*ux)>radius)continue;
    if(!layout&&!terrainLineClear(player,center,17.25,resource?resource.height*.35:9))continue;
    distance=along;enemy=candidate;
  }
  const start={x:player.x,y:player.y,z:layout?16:17.25};
  const finish={x:player.x+ux*distance,y:player.y+uy*distance,z:9};
  const round={start,finish,time,duration:Math.max(26,distance/1.65),source:'player',enemy};
  const facing=projectShot(round,!!layout);
  return {round,facing};
}

export function projectShot(round,cave){
  const sample=p=>cave?(cave.relief?.project??project)(p.x,p.y):projectSurface(p.x,p.y);
  const a=sample(round.start),b=sample(round.finish);
  a.y-=round.start.z;b.y-=round.finish.z;
  const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1;
  const facing={x:dx/len,y:dy/len},barrel=cave?0:Math.min(16.5,len);
  round.origin={x:a.x+barrel*facing.x,y:a.y+barrel*facing.y};
  round.end=b;
  return facing;
}
