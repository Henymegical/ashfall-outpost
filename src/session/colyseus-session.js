import { Client } from '@colyseus/sdk';
import {
  COMMAND_MESSAGE, PROTOCOL_VERSION, readSnapshot, ROOM_NAME, RESULT_MESSAGE,
} from '../../shared/protocol/index.js';

export async function connectColyseus({ endpoint, roomId, seed:requestedSeed, onSnapshot, onStatus, onResult, onVolumeReset, onVolumeChunk }) {
  const client = new Client(endpoint);
  const seed=requestedSeed??new URLSearchParams(location.search).get('seed');
  const options = { ...(seed!==null?{seed:Number(seed)}:{}),version: PROTOCOL_VERSION, world:'volume' };
  const room = roomId
    ? await client.joinById(roomId, options)
    : await client.create(ROOM_NAME, options);

  room.reconnection.minUptime = 0;
  let connected = true;
  const receiveState = state => {
    if (state?.version === PROTOCOL_VERSION) onSnapshot(readSnapshot(state.toJSON(), room.sessionId));
  };
  room.onStateChange(receiveState);
  room.onMessage(RESULT_MESSAGE, onResult);
  room.onMessage('volume-reset',onVolumeReset??(()=>{}));room.onMessage('volume-chunk',onVolumeChunk??(()=>{}));room.send('volume-ready',{});
  room.onDrop(() => {
    connected = false;
    onStatus('reconnecting');
  });
  room.onReconnect(() => {
    connected = true;
    onStatus('connected');
    room.send('volume-ready',{});
  });
  room.onLeave(() => {
    connected = false;
    onStatus('closed');
  });
  // State may arrive on either side of the join promise resolving.
  receiveState(room.state);

  return {
    playerId: room.sessionId,
    roomId: room.roomId,
    send(command) {
      if (connected) room.send(COMMAND_MESSAGE, command);
    },
    close: () => room.leave(),
  };
}
