import { Server } from '@colyseus/core';
import { Encoder } from '@colyseus/schema';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { ROOM_NAME } from '../shared/protocol/index.js';
import { OutpostRoom } from './outpost-room.js';

export function createServer({ gracefullyShutdown = true } = {}) {
  // Large physical factories need bounded schema buffer headroom.
  Encoder.BUFFER_SIZE=Math.max(Encoder.BUFFER_SIZE,256*1024);
  const transport = new WebSocketTransport({ maxPayload: 4096 });
  const server = new Server({ transport, gracefullyShutdown, greet: false });
  server.define(ROOM_NAME,OutpostRoom);
  return { server, transport };
}
