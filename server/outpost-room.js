import { enterCave } from '../shared/simulation/cave.js';
import { Room, ServerError } from '@colyseus/core';
import {
  COMMAND_MESSAGE, MOVE, parseCommand, PROTOCOL_VERSION, RESULT_MESSAGE,
} from '../shared/protocol/index.js';
import {
  addPlayer, applyCommand, createMatch, navigationPending, removePlayer, setConnected, STEP_MS, stepMatch,
} from '../shared/simulation/match.js';
import { addPlayerView, RoomState, syncRoomState } from './room-schema.js';

export class OutpostRoom extends Room {
  onCreate(options={}) {
    this.maxClients = 4;
    this.maxMessagesPerSecond = 60;
    this.patchRate = STEP_MS;
    const seed=Number.isInteger(options.seed)&&options.seed>=0&&options.seed<=0xffffffff?options.seed:Math.floor(Math.random()*4294967296);
    this.match=createMatch(0,seed);
    this.commands = [];
    this.accumulatedTime = 0;
    this.state = new RoomState();
    syncRoomState(this.state, this.match);

    this.onMessage(COMMAND_MESSAGE, (client, payload) => {
      const command = parseCommand(payload);
      const player = this.match.players.get(client.sessionId);
      if (!command || !player?.connected) return;
      if (command.type === MOVE) {
        applyCommand(this.match, player, command);
      } else {
        this.commands.push({ client, command });
      }
    });

    this.setSimulationInterval(delta => this.advance(delta), STEP_MS);
  }

  onAuth(_client, options) {
    if (options?.version !== PROTOCOL_VERSION) {
      throw new ServerError(4000, 'Несовместимая версия клиента');
    }
    return true;
  }

  onJoin(client,options) {
    const player = addPlayer(this.match, client.sessionId);
    if(this.constructor.devCaveSpawn===true&&options?.spawn==='cave'){Object.assign(player,this.match.terrain.entry);enterCave(this.match,player);}
    addPlayerView(this.state, client, player);
  }

  onDrop(client) {
    setConnected(this.match.players.get(client.sessionId), false);
    this.commands = this.commands.filter(entry => entry.client !== client);
    this.allowReconnection(client, 30).catch(()=>{});
  }

  onReconnect(client) {
    setConnected(this.match.players.get(client.sessionId), true);
  }

  onLeave(client) {
    removePlayer(this.match, client.sessionId);
    this.state.players.delete(client.sessionId);
    this.state.bags.delete(client.sessionId);
  }

  advance(delta) {
    this.accumulatedTime = Math.min(this.accumulatedTime + delta, STEP_MS * 5);
    while (this.accumulatedTime >= STEP_MS) {
      const deferred=[];
      for (const { client, command } of this.commands) {
        const player = this.match.players.get(client.sessionId);
        if (!player?.connected) continue;
        if(navigationPending(this.match,player,command)){deferred.push({client,command});continue;}
        const result = applyCommand(this.match, player, command);
        client.send(RESULT_MESSAGE, { id: command.id, ...result });
      }
      this.commands = deferred;
      stepMatch(this.match);
      this.accumulatedTime -= STEP_MS;
    }
    syncRoomState(this.state, this.match);
  }
}
