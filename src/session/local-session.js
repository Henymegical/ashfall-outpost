import {parseVolumeCommand,serializeVolumeMatch} from '../../shared/simulation/volume-match.js';
import {volumeChunkEdits,volumeStreamingChunks} from '../../shared/simulation/planet-volume.js';
import { parseCommand, readSnapshot } from '../../shared/protocol/index.js';
import { projectMatch } from '../../shared/protocol/match-state.js';
import { addPlayer, applyCommand, createMatch, STEP_MS, stepMatch } from '../../shared/simulation/match.js';
import {processQueuedActions} from '../../shared/simulation/queued-actions.js';

export function connectLocal({ onSnapshot, onResult, seed=8237,raw,volumeTestAccess=false,onVolumeReset,onVolumeChunk }) {
  const match = createMatch(0,seed,{raw,volumeTestAccess:volumeTestAccess===true});
  const playerId = 'local';
  const player=addPlayer(match, playerId);
  let closed = false,paused=false;
  let commands = [],volumeEpoch=-1,volumeChunks=new Map(),surfaceInterest={};
  const stream=()=>{
   if(volumeEpoch!==match.epoch){volumeEpoch=match.epoch;volumeChunks.clear();surfaceInterest={};onVolumeReset?.({epoch:match.epoch,seed:match.volumeWorld.seed});}
   const actor=match.players.get(playerId)?.volumeActor;if(!actor)return;
   const desired=new Set(volumeStreamingChunks(match.volumeWorld,actor.position,surfaceInterest));for(const id of volumeChunks.keys())if(!desired.has(id))volumeChunks.delete(id);
   for(const id of desired){const revision=match.volumeWorld.revisions.get(id)??0;if(volumeChunks.get(id)===revision)continue;const edits=volumeChunkEdits(match.volumeWorld,id);if(edits.length)onVolumeChunk?.({epoch:match.epoch,id,revision,edits});volumeChunks.set(id,revision);}
   match.volumeUpdates.clear();
  };
  const publish = () => onSnapshot(readSnapshot(projectMatch(match), playerId));

  const timer = setInterval(() => {
    if(paused)return;
    const pending=commands;commands=[];
    const deferred=processQueuedActions(match,pending,
      ()=>match.players.get(playerId),(_,result)=>onResult(result));
    commands.unshift(...deferred);
    stepMatch(match);
    stream();
    publish();
  }, STEP_MS);
  stream();
  publish();

  return {
    playerId,
    roomId: null,
    send(payload) {
      const command=parseVolumeCommand(payload)??parseCommand(payload);
      if (closed || paused || !command) return;
      if (command.type==='volume-move') applyCommand(match, match.players.get(playerId), command);
      else commands.push({command});
    },
    save:()=>serializeVolumeMatch(match),
    setPaused(value){paused=Boolean(value);if(paused){const actor=match.players.get(playerId);if(actor){actor.volumeMove={...actor.volumeMove,x:0,y:0,jump:false,received:-Infinity};actor.volumeQueue.length=0;actor.volumeMine=null;}}return paused;},
    close() {
      closed = true;
      clearInterval(timer);
    },
  };
}
