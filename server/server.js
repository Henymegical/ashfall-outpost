import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { ROOM_NAME } from '../shared/protocol/index.js';
import { OutpostRoom } from './outpost-room.js';

export function createServer({ gracefullyShutdown = true, devCaveSpawn=false } = {}) {
  const transport = new WebSocketTransport({ maxPayload: 4096 });
  const server = new Server({ transport, gracefullyShutdown, greet: false });
  const RoomClass=devCaveSpawn?class DevOutpostRoom extends OutpostRoom {static devCaveSpawn=true;}:OutpostRoom;
  server.define(ROOM_NAME, RoomClass);
  return { server, transport };
}
