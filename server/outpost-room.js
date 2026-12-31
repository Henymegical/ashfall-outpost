import {parseVolumeCommand} from '../shared/simulation/volume-match.js';
import {volumeNearbyChunks,volumeChunkEdits} from '../shared/simulation/planet-volume.js';
import { enterCave } from '../shared/simulation/cave.js';
import { Room, ServerError } from '@colyseus/core';
import {
  COMMAND_MESSAGE, MOVE, parseCommand, PROTOCOL_VERSION, RESULT_MESSAGE,
} from '../shared/protocol/index.js';
import {
  addPlayer, applyCommand, createMatch, removePlayer, setConnected, STEP_MS, stepMatch,
} from '../shared/simulation/match.js';
import { addPlayerView, RoomState, syncRoomState } from './room-schema.js';
import {processQueuedActions} from '../shared/simulation/queued-actions.js';

export class OutpostRoom extends Room {
  onCreate(options={}) {
    this.maxClients = 4;
    this.maxMessagesPerSecond = 60;
    this.patchRate = STEP_MS;
    const seed=Number.isInteger(options.seed)&&options.seed>=0&&options.seed<=0xffffffff?options.seed:Math.floor(Math.random()*4294967296);
    this.match=createMatch(0,seed,{volume:options.world==='volume'});
    this.volumePeers=new Map();
    this.commands = [];
    this.accumulatedTime = 0;
    this.state = new RoomState();
    syncRoomState(this.state, this.match);

    this.onMessage(COMMAND_MESSAGE, (client, payload) => {
      const command = this.match.volumeWorld?(parseVolumeCommand(payload)??parseCommand(payload)):parseCommand(payload);
      const player = this.match.players.get(client.sessionId);
      if (!command || !player?.connected) return;
      if (command.type === MOVE || command.type === 'volume-move') {
        applyCommand(this.match, player, command);
      } else {
        this.commands.push({ client, command });
      }
    });

    this.onMessage('volume-ready',(client)=>{if(this.match.volumeWorld&&this.match.players.get(client.sessionId)?.connected)this.volumePeers.set(client.sessionId,{chunks:new Map(),epoch:-1,ready:true});});
    this.setSimulationInterval(delta => this.advance(delta), STEP_MS);
  }

  onAuth(_client, options) {
    if (options?.version !== PROTOCOL_VERSION) {
      throw new ServerError(4000, 'Несовместимая версия клиента');
    }
    if(Boolean(this.match.volumeWorld)!==(options?.world==='volume'))throw new ServerError(4000,'Несовместимый тип мира');
    return true;
  }

  onJoin(client,options) {
    const player = addPlayer(this.match, client.sessionId);
    if(!this.match.volumeWorld&&this.constructor.devCaveSpawn===true&&options?.spawn==='cave'){Object.assign(player,this.match.terrain.entry);enterCave(this.match,player);}
    addPlayerView(this.state, client, player);
    if(this.match.volumeWorld)this.volumePeers.set(client.sessionId,{chunks:new Map(),epoch:-1});
  }

  onDrop(client) {
    setConnected(this.match.players.get(client.sessionId), false);
    this.commands = this.commands.filter(entry => entry.client !== client);
    this.allowReconnection(client, 30).catch(()=>{});
  }

  onReconnect(client) {
    setConnected(this.match.players.get(client.sessionId), true);
    if(this.match.volumeWorld)this.volumePeers.set(client.sessionId,{chunks:new Map(),epoch:-1});
  }

  onLeave(client) {
    removePlayer(this.match, client.sessionId);
    this.state.players.delete(client.sessionId);
    this.state.bags.delete(client.sessionId);
    this.volumePeers.delete(client.sessionId);
  }

  advance(delta) {
    this.accumulatedTime = Math.min(this.accumulatedTime + delta, STEP_MS * 5);
    while (this.accumulatedTime >= STEP_MS) {
      this.commands=processQueuedActions(this.match,this.commands,
        entry=>this.match.players.get(entry.client.sessionId),
        (entry,result)=>entry.client.send(RESULT_MESSAGE,result));
      stepMatch(this.match);
      this.accumulatedTime -= STEP_MS;
    }
    syncRoomState(this.state, this.match);
    if(this.match.volumeWorld)this.streamVolume();
  }

  streamVolume(){
    const match=this.match,world=match.volumeWorld;
    for(const client of this.clients){
      const player=match.players.get(client.sessionId),peer=this.volumePeers.get(client.sessionId);
      if(!player?.connected||!peer?.ready)continue;
      if(peer.epoch!==match.epoch){peer.chunks.clear();peer.epoch=match.epoch;client.send('volume-reset',{epoch:match.epoch,seed:world.seed});}
      const desired=new Set(volumeNearbyChunks(player.volumeActor.position));
      for(const id of peer.chunks.keys())if(!desired.has(id))peer.chunks.delete(id);
      for(const id of desired){
        const revision=world.revisions.get(id)??0;if(peer.chunks.get(id)===revision)continue;
        const edits=volumeChunkEdits(world,id);
        // Initial unedited chunks are deterministic and require no payload.
        for(let i=0;i<edits.length;i+=200)client.send('volume-chunk',{epoch:match.epoch,id,revision,edits:edits.slice(i,i+200)});
        peer.chunks.set(id,revision);
      }
    }
    match.volumeUpdates.clear();
  }
}
