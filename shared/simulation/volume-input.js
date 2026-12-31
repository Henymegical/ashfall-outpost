// Retire received movement sequences on a discontinuity. A queue discarded
// on disconnect or respawn must not leave the client replaying stale input.
export function retireVolumeMovement(player){
 if(!player.volumeActor)return;
 player.volumeAck=Math.max(player.volumeAck??0,player.volumeMove?.seq??0,...(player.volumeQueue??[]).map(input=>input.seq));
 player.moveAck=player.volumeAck;
 player.volumeQueue.length=0;
 player.volumeMove={...player.volumeMove,x:0,y:0,jump:false,received:-Infinity};
 player.volumeMine=null;player.volumeTerraform=null;player.moving=false;
}
