import {propId} from '../shared/simulation/world.js';

// Most snapshots retain the same authoritative ID. Resolve and retire it
// directly. Build the secondary coordinate lookup only on the rare startup/
// migration fallback, and never consume an already-used object twice.
export function createVolumeUnitMatcher(units){
 const remaining=new Map(units.map(p=>[p.id??propId(p),p]));let positions=null;
 const position=p=>propId(p);
 function take(id,data){
  if(remaining.has(id)){const p=remaining.get(id);remaining.delete(id);return p;}
  if(!positions){positions=new Map();for(const [key,p] of remaining){const where=position(p),list=positions.get(where)??[];list.push(key);positions.set(where,list);}}
  const candidates=positions.get(position(data));if(!candidates)return null;
  while(candidates.length){const key=candidates.shift();if(remaining.has(key)){const p=remaining.get(key);remaining.delete(key);return p;}}
  return null;
 }
 return {take,remaining:()=>remaining.values()};
}
// Preserve the shared props array and its ordering when a large set of
// structures is removed; one scan instead of repeated find/splice scans.
export function removeVolumeUnitProps(props,removed){
 if(!removed.size)return;
 let write=0;for(let i=0;i<props.length;i++)if(!removed.has(props[i]))props[write++]=props[i];props.length=write;
}
