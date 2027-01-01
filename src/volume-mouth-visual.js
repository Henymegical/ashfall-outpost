import {vlength,vsub} from '../shared/simulation/planet-volume.js';

// Two actual nearby eroded openings, with their own entry axis and scale.
// Stable world-space descriptors, independent of orbit or zoom.
export function fillVolumeMouthVisual(world,position,origins,directions){
 origins.fill(0);directions.fill(0);
 let first=null,second=null,a=2200,b=2200;
 for(const mouth of [...(world.entrances??[]),...(world.riftFacility?.entrances??[])]){
  if(!mouth.entry)continue;
  const distance=vlength(vsub(mouth.surface,position));
  if(distance<a){second=first;b=a;first=mouth;a=distance;}
  else if(distance<b){second=mouth;b=distance;}
 }
 let i=0;
 for(const m of [first,second]){
  if(m){origins.set(m.surface,i*4);origins[i*4+3]=m.entry.lengthScale;
   directions.set(m.entry.forward,i*4);directions[i*4+3]=m.entry.depthScale;}
  i++;
 }
 return first?(second?2:1):0;
}
