import {SPHERE_VERSION,parseSphereCell} from '../simulation/spherical-world.js';
export const SPHERE_ROOM_NAME='spherical-expedition',SPHERE_PROTOCOL=SPHERE_VERSION,SPHERE_COMMAND='sphere-command',SPHERE_RESULT='sphere-result';
export function parseSphereCommand(raw){
 if(!raw||typeof raw!=='object'||!Number.isSafeInteger(raw.seq)||raw.seq<1)return null;
 if(raw.type==='move'&&[-1,0,1].includes(raw.x)&&[-1,0,1].includes(raw.y)&&Number.isFinite(raw.yaw)&&Math.abs(raw.yaw)<=Math.PI*100&&typeof raw.quick==='boolean')return {type:'move',seq:raw.seq,x:raw.x,y:raw.y,yaw:raw.yaw%(2*Math.PI),quick:raw.quick};
 if(raw.type==='mine'&&parseSphereCell(raw.cell))return {type:'mine',seq:raw.seq,cell:raw.cell};
 if(raw.type==='beacon')return {type:'beacon',seq:raw.seq};
 return null;
}
