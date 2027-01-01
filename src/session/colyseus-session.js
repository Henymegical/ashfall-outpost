import { Client } from '@colyseus/sdk';
import {
  COMMAND_MESSAGE, PROTOCOL_VERSION, readSnapshot, ROOM_NAME, RESULT_MESSAGE,
} from '../../shared/protocol/index.js';

// Only the same-origin protected preview can need its access cookie renewed.
// Never ask for credentials here, relax host/origin checks, or persist the
// reconnection token outside the existing SDK's in-memory room.
export async function hostedPreviewAuthStatus(endpoint,where=globalThis.location,fetcher=globalThis.fetch,signal) {
  try {
    if(!where?.origin||new URL(endpoint,where.href).origin!==where.origin)return 'unknown';
    const response=await fetcher(new URL('/preview-status',where.origin),{credentials:'same-origin',cache:'no-store',signal});
    if(response.status===401)return 'required';
    if(response.ok&&response.headers?.get('content-type')?.includes('application/json'))return 'valid';
  }catch{}
  return 'unknown';
}

export async function connectColyseus({ endpoint, roomId, seed:requestedSeed, onSnapshot, onStatus, onResult, onVolumeReset, onVolumeChunk }) {
  const client = new Client(endpoint);
  const seed=requestedSeed??new URLSearchParams(location.search).get('seed');
  const options = { ...(seed!==null?{seed:Number(seed)}:{}),version: PROTOCOL_VERSION, world:'volume' };
  const room = roomId
    ? await client.joinById(roomId, options)
    : await client.create(ROOM_NAME, options);

  room.reconnection.minUptime = 0;
  let connected = true,closed=false,authTimer=null,authCheck=null,lastStatus='connected';
  const status=value=>{if(lastStatus!==value){lastStatus=value;onStatus(value);}};
  const stopAuthMonitor=()=>{if(authTimer!==null){clearInterval(authTimer);authTimer=null;}authCheck?.abort();authCheck=null;};
  const inspectAuth=async()=>{
    if(connected||closed||authCheck)return;
    const controller=new AbortController();authCheck=controller;
    const timeout=setTimeout(()=>controller.abort(),2200);
    try{
      const answer=await hostedPreviewAuthStatus(endpoint,location,fetch,controller.signal);
      if(!connected&&!closed&&authCheck===controller){
        if(answer==='required')status('reauth-required');
        else if(answer==='valid')status('reconnecting');
      }
    }finally{clearTimeout(timeout);if(authCheck===controller)authCheck=null;}
  };
  const startAuthMonitor=()=>{
    stopAuthMonitor();
    if(new URL(endpoint,location.href).origin===location.origin){inspectAuth();authTimer=setInterval(inspectAuth,2000);}
  };
  const receiveState = state => {
    if (state?.version === PROTOCOL_VERSION) onSnapshot(readSnapshot(state.toJSON(), room.sessionId));
  };
  room.onStateChange(receiveState);
  room.onMessage(RESULT_MESSAGE, onResult);
  room.onMessage('volume-reset',onVolumeReset??(()=>{}));room.onMessage('volume-chunk',onVolumeChunk??(()=>{}));room.send('volume-ready',{});
  room.onDrop(() => {
    connected = false;
    if(lastStatus!=='reauth-required')status('reconnecting');
    if(authTimer===null)startAuthMonitor();
  });
  room.onReconnect(() => {
    connected = true;
    stopAuthMonitor();
    status('connected');
    room.send('volume-ready',{});
  });
  room.onLeave(() => {
    connected = false;closed=true;stopAuthMonitor();
    status('closed');
  });
  // State may arrive on either side of the join promise resolving.
  receiveState(room.state);

  return {
    playerId: room.sessionId,
    roomId: room.roomId,
    send(command) {
      if (connected) room.send(COMMAND_MESSAGE, command);
    },
    close: () => {closed=true;stopAuthMonitor();return room.leave();},
  };
}
