import {SphericalRoom} from './spherical-room.js';
import {SPHERE_ROOM_NAME} from '../shared/protocol/spherical.js';
import { Server } from '@colyseus/core';
import { Encoder } from '@colyseus/schema';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { ROOM_NAME } from '../shared/protocol/index.js';
import { OutpostRoom } from './outpost-room.js';

export function createServer({ gracefullyShutdown = true, devCaveSpawn=false } = {}) {
  // A generated 24-depth world measured ~172 KiB on a full late-join
  // snapshot. Reserve enough to avoid growth and copy allocations.
  Encoder.BUFFER_SIZE=Math.max(Encoder.BUFFER_SIZE,256*1024);
  const transport = new WebSocketTransport({ maxPayload: 4096 });
  const server = new Server({ transport, gracefullyShutdown, greet: false });
  const RoomClass=devCaveSpawn?class DevOutpostRoom extends OutpostRoom {static devCaveSpawn=true;}:OutpostRoom;
  server.define(ROOM_NAME, RoomClass);
  server.define(SPHERE_ROOM_NAME,SphericalRoom);
  return { server, transport };
}
