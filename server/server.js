import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { ROOM_NAME } from '../shared/protocol/index.js';
import { OutpostRoom } from './outpost-room.js';

export function createServer({ gracefullyShutdown = true } = {}) {
  const transport = new WebSocketTransport({ maxPayload: 4096 });
  const server = new Server({ transport, gracefullyShutdown, greet: false });
  server.define(ROOM_NAME, OutpostRoom);
  return { server, transport };
}
