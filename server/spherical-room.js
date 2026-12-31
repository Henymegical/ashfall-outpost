import {Room,ServerError} from '@colyseus/core';
import {defineTypes,Schema,MapSchema,StateView,view} from '@colyseus/schema';
import {SPHERE_PROTOCOL,SPHERE_COMMAND,SPHERE_RESULT,parseSphereCommand} from '../shared/protocol/spherical.js';
import {createSphericalWorld,addSphericalPlayer,stepSphericalPlayer,mineSphericalCell,buildSphericalBeacon} from '../shared/simulation/spherical-world.js';
class SphericalPlayerState extends Schema {}
defineTypes(SphericalPlayerState,{nx:'float64',ny:'float64',nz:'float64',fx:'float64',fy:'float64',fz:'float64',travel:'float64',moving:'boolean',quick:'boolean',connected:'boolean',ack:'number'});
class SphericalBagState extends Schema {}
defineTypes(SphericalBagState,{hematite:'number',cuprite:'number',crystal:'number'});
class SphericalRoomState extends Schema {constructor(){super();this.players=new MapSchema();this.bags=new MapSchema();this.reserves=new MapSchema();this.beacons=new MapSchema();}}
defineTypes(SphericalRoomState,{seed:'uint32',players:{map:SphericalPlayerState},bags:{map:SphericalBagState},reserves:{map:'uint8'},beacons:{map:'string'}});
view()(SphericalRoomState.prototype,'bags');
const stop=()=>({x:0,y:0,yaw:0,quick:false});
export class SphericalRoom extends Room {
 onCreate(opts={}){
  this.maxClients=4;this.maxMessagesPerSecond=60;this.patchRate=50;
  const seed=Number.isSafeInteger(opts.seed)&&opts.seed>=0&&opts.seed<=0xffffffff?opts.seed:10000;
  this.world=createSphericalWorld(seed);this.state=new SphericalRoomState();this.state.seed=seed;this.time=0;this.acc=0;
  this.onMessage(SPHERE_COMMAND,(client,raw)=>{
   const cmd=parseSphereCommand(raw),p=this.world.players.get(client.sessionId);if(!cmd||!p?.connected||cmd.seq<=p.seq)return;
   p.seq=cmd.seq;
   if(cmd.type==='move'){p.input=cmd;p.inputAt=this.time;return;}
   const result=cmd.type==='mine'?mineSphericalCell(this.world,p,cmd.cell):buildSphericalBeacon(this.world,p);
   if(!result.error&&cmd.type==='mine')this.state.reserves.set(cmd.cell,result.reserve);
   if(!result.error&&cmd.type==='beacon')this.state.beacons.set(result.id,JSON.stringify(this.world.beacons.get(result.id)));
   this.syncPlayer(p);client.send(SPHERE_RESULT,{seq:cmd.seq,type:cmd.type,...result});
  });
  this.setSimulationInterval(delta=>{this.acc=Math.min(this.acc+delta,250);while(this.acc>=50){this.time+=50;for(const p of this.world.players.values())if(p.connected){stepSphericalPlayer(this.world,p,this.time-p.inputAt<=350?p.input:stop(),50);this.syncPlayer(p);}this.acc-=50;}},50);
 }
 onAuth(_client,opts){if(opts.version!==SPHERE_PROTOCOL)throw new ServerError(4000,'Несовместимая версия сферической экспедиции');return true;}
 onJoin(client){const p=addSphericalPlayer(this.world,client.sessionId);Object.assign(p,{connected:true,seq:0,input:stop(),inputAt:0});this.state.players.set(p.id,new SphericalPlayerState());const bag=new SphericalBagState();this.state.bags.set(p.id,bag);client.view=new StateView();client.view.add(bag);this.syncPlayer(p);}
 syncPlayer(p){
  const v=this.state.players.get(p.id),b=this.state.bags.get(p.id);if(!v||!b)return;
  const [nx,ny,nz]=p.frame.up,[fx,fy,fz]=p.frame.forward;
  Object.assign(v,{nx,ny,nz,fx,fy,fz,travel:p.travel,moving:p.moving,quick:p.quick,connected:p.connected,ack:p.seq});
  Object.assign(b,p.bag);
 }
 onDrop(client){const p=this.world.players.get(client.sessionId);if(p){p.connected=false;p.input=stop();p.moving=false;this.syncPlayer(p);}this.allowReconnection(client,20).catch(()=>{});}
 onReconnect(client){const p=this.world.players.get(client.sessionId);if(p){p.connected=true;p.input=stop();this.syncPlayer(p);}const bag=this.state.bags.get(client.sessionId);if(bag){client.view=new StateView();client.view.add(bag);}}
 onLeave(client){this.world.players.delete(client.sessionId);this.state.players.delete(client.sessionId);this.state.bags.delete(client.sessionId);}
}
