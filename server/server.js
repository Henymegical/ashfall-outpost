import { Server } from '@colyseus/core';
import { Encoder } from '@colyseus/schema';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { ROOM_NAME } from '../shared/protocol/index.js';
import { OutpostRoom } from './outpost-room.js';

export function createServer({ gracefullyShutdown = true, devCaveSpawn=false } = {}) {
  // All three caves plus expanded surface collections can exceed the default
  // 8 KiB initial encoder buffer; avoid growth allocations during live play.
  Encoder.BUFFER_SIZE=Math.max(Encoder.BUFFER_SIZE,64*1024);
  const transport = new WebSocketTransport({ maxPayload: 4096 });
  const server = new Server({ transport, gracefullyShutdown, greet: false });
  const RoomClass=devCaveSpawn?class DevOutpostRoom extends OutpostRoom {static devCaveSpawn=true;}:OutpostRoom;
  server.define(ROOM_NAME, RoomClass);
  return { server, transport };
}
