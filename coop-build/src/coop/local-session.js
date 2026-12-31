import {parseVolumeCommand} from '../../../shared/simulation/volume-match.js';
import {volumeChunkEdits} from '../../../shared/simulation/planet-volume.js';
import {withYaw,BASE_YAW} from '../../../shared/simulation/projection.js';
import { enterCave, CAVE_ENTRY } from '../../../shared/simulation/cave.js';
import { MOVE, parseCommand, readSnapshot } from '../../../shared/protocol/index.js';
import { projectMatch } from '../../../shared/protocol/match-state.js';
import { addPlayer, applyCommand, createMatch, STEP_MS, stepMatch } from '../../../shared/simulation/match.js';
import {processQueuedActions} from '../../../shared/simulation/queued-actions.js';

export function connectLocal({ onSnapshot, onResult, seed=null,spawnCave=false,volume=false,onVolumeReset,onVolumeChunk }) {
  const match = createMatch(0,seed,{volume});
  const playerId = 'local';
  const player=addPlayer(match, playerId);
  if(spawnCave&&!volume){Object.assign(player,match.terrain.entry);enterCave(match,player);}
  let closed = false;
  let commands = [];
  const publish = () => onSnapshot(readSnapshot(projectMatch(match), playerId));

  const timer = setInterval(() => {
    const pending=commands;commands=[];
    const deferred=withYaw(BASE_YAW,()=>processQueuedActions(match,pending,
      ()=>match.players.get(playerId),(_,result)=>onResult(result)));
    commands.unshift(...deferred);
    withYaw(BASE_YAW,()=>stepMatch(match));
    if(volume){for(const id of match.volumeUpdates)onVolumeChunk?.({epoch:match.epoch,id,edits:volumeChunkEdits(match.volumeWorld,id)});match.volumeUpdates.clear();}
    publish();
  }, STEP_MS);
  if(volume)onVolumeReset?.({epoch:match.epoch,seed:match.volumeWorld.seed});
  publish();

  return {
    playerId,
    roomId: null,
    send(payload) {
      const command = volume?(parseVolumeCommand(payload)??parseCommand(payload)):parseCommand(payload);
      if (closed || !command) return;
      if (command.type === MOVE||command.type==='volume-move') applyCommand(match, match.players.get(playerId), command);
      else commands.push({command});
    },
    close() {
      closed = true;
      clearInterval(timer);
    },
  };
}
