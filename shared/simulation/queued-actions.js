import {applyCommand,navigationPending} from './match.js';

const miningOrder=type=>type==='mine'||type==='mine-stop';
// A release must follow its own deferred press, even if the authoritative
// movement which enables the press has not yet been consumed. Cancel/fire/zone
// changes instead retire older pending mining commands, before the next tick.
// This helper is shared by the real room and in-browser local co-op.
export function processQueuedActions(match,entries,playerFor,respond,apply=applyCommand){
  const deferred=[],epoch=match.epoch;
  for(const entry of entries){
    const player=playerFor(entry),{command}=entry;
    if(!player?.connected)continue;
    if(match.epoch!==epoch){respond(entry,{id:command.id,error:'match-ended'});continue;}
    const olderMining=miningOrder(command.type)&&deferred.some(other=>playerFor(other)===player&&miningOrder(other.command.type));
    if(navigationPending(match,player,command)||olderMining){
      // Stop any already-active repetition immediately; replay the release
      // after its queued press so a quick tap starts at most one cycle.
      if(command.type==='mine-stop')apply(match,player,command);
      deferred.push(entry);continue;
    }
    const zone=player.zone,sector=player.caveSector;
    const result=apply(match,player,command);
    if(match.epoch!==epoch){for(const other of deferred)respond(other,{id:other.command.id,error:'match-ended'});deferred.length=0;}
    if(!result.error&&(command.type==='mine-cancel'||command.type==='fire'||zone!==player.zone||sector!==player.caveSector)){
      for(let i=deferred.length-1;i>=0;i--){
        const other=deferred[i];if(playerFor(other)!==player||!miningOrder(other.command.type))continue;
        deferred.splice(i,1);respond(other,{id:other.command.id,error:null});
      }
    }
    respond(entry,{id:command.id,...result});
  }
  return deferred;
}
