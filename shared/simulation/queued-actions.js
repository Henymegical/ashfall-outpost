import {applyCommand} from './match.js';
// Spherical movement and actions have their own authoritative sequences.
// Apply queued actions exactly once in arrival order; a match restart
// invalidates all commands still queued for the retired epoch.
export function processQueuedActions(match,entries,playerFor,respond,apply=applyCommand){
 const epoch=match.epoch;
 for(const entry of entries){const player=playerFor(entry),{command}=entry;if(!player?.connected)continue;
  if(match.epoch!==epoch){respond(entry,{id:command.id,error:'match-ended'});continue;}
  respond(entry,{id:command.id,...apply(match,player,command)});
 }
 return [];
}
