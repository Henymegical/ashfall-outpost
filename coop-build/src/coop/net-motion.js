import { moveActor } from '../../../shared/simulation/world.js';
import { unproject } from '../../../shared/simulation/projection.js';
import {caveDirection} from '../../../shared/simulation/cave-relief.js';
import { surfaceDirection } from '../../../shared/simulation/terrain.js';
import { STEP_MS } from '../../../shared/simulation/match.js';

export const INTERPOLATION_DELAY=100;
const MAX_PENDING=12, MAX_STALE=500;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const direction=(x,y)=>{const length=Math.hypot(x,y);return length?{x:x/length,y:y/length}:{x:0,y:0};};
const zero=()=>({x:0,y:0});
const active=p=>Boolean(p.x||p.y);
function step(position,input,ms,canMove,zone,relief){
  if(active(input)){const d=direction(input.x,input.y);const velocity=input.world??(zone==='surface'?surfaceDirection(position.x,position.y,d.x,d.y):(zone==='cave'||zone==='passage')?caveDirection(relief,position.x,position.y,d.x,d.y):unproject(d.x,d.y));moveActor(position,velocity,ms,canMove);}
  return position;
}
function applySegments(position,segments,canMove,zone,relief){
  for(const segment of segments)step(position,segment,segment.ms,canMove,zone,relief);
  return position;
}
// Each transmitted packet covers exactly one 50 ms server tick, but may
// contain several ordered input segments inside that tick. A quick 8 ms tap
// therefore remains 8 ms on both client and server, not a guessed whole tick.
export class LocalMotion{
  constructor(worldInput=false){this.worldInput=worldInput;}
  reset(player,now){
    this.server={...player};
    this.base={x:player.x,y:player.y};
    this.position={...this.base};
    this.facing={x:player.facingX,y:player.facingY};
    this.seq=Math.max(this.seq??0,player.moveAck??0);
    this.pending=[];this.input=zero();this.partial=[];
    this.offset=zero();this.receivedAt=now;this.lastAdvance=Math.floor(now);
    this.accumulator=0;this.dirty=false;this.moving=false;this.reconciliationError=0;
  }
  rebase(from,to,player){
    // Pending inputs are velocities, so only positions change chart.
    const dx=from.offset.x-to.offset.x,dy=from.offset.y-to.offset.y;
    for(const p of [this.base,this.server,this.position]){
      p.x+=dx;p.y+=dy;
    }
    Object.assign(this.server,{zone:player.zone,caveSector:player.caveSector,passageDepth:player.passageDepth});
    this.dirty=true;
  }
  receive(player,now){
    if(!this.position||this.server.zone!==player.zone||this.server.caveSector!==player.caveSector||distance(this.server,player)>120){
      this.reset(player,now);return;
    }
    this.server={...player};this.receivedAt=now;
    const ack=player.moveAck??0;
    this.seq=Math.max(this.seq,ack);
    this.pending=this.pending.filter(frame=>frame.seq>ack);
    this.dirty=true;
  }
  append(input,ms){
    if(ms<=0)return;
    const last=this.partial.at(-1);
    if(last&&last.x===input.x&&last.y===input.y&&last.world?.x===input.world?.x&&last.world?.y===input.world?.y)last.ms+=ms;
    else this.partial.push({...input,ms});
    this.accumulator+=ms;
  }
  commit(send,canMove){
    if(this.accumulator<STEP_MS)return;
    const segments=this.partial;
    if(segments.some(active)&&this.pending.length<MAX_PENDING){
      const last=segments.at(-1);
      const frame={x:last.x,y:last.y,seq:++this.seq,segments};
      this.pending.push(frame);
      applySegments(this.base,segments,canMove,this.server.zone,this.relief);
      send(frame);
    }
    this.partial=[];this.accumulator=0;
  }
  halt(now,canMove,send){
    if(!this.position)return;
    this.advance(0,0,0,now,canMove,true,send);
    if(this.accumulator>0){
      this.append(zero(),STEP_MS-this.accumulator);
      this.commit(send,canMove);
    }
    this.input=zero();this.moving=false;
  }
  advance(x,y,dt,now,canMove,enabled,send=()=>{}){
    if(!this.position)return null;
    const stamp=Math.max(this.lastAdvance,Math.floor(now));
    const elapsed=clamp(stamp-this.lastAdvance,0,150);
    this.lastAdvance=stamp;
    const available=enabled&&now-this.receivedAt<MAX_STALE;
    if(!available){x=0;y=0;}
    const input={x,y};
    if(this.worldInput&&active(input)){
      const d=direction(x,y),p=this.position;
      input.world=this.server.zone==='surface'?surfaceDirection(p.x,p.y,d.x,d.y):(this.server.zone==='cave'||this.server.zone==='passage')?caveDirection(this.relief,p.x,p.y,d.x,d.y):unproject(d.x,d.y);
    }
    if(this.dirty){
      const rebuilt={x:this.server.x,y:this.server.y};
      for(const frame of this.pending)applySegments(rebuilt,frame.segments,canMove,this.server.zone,this.relief);
      const error={x:this.base.x-rebuilt.x,y:this.base.y-rebuilt.y};
      this.reconciliationError=Math.hypot(error.x,error.y);
      if(this.reconciliationError<64){
        this.offset.x+=error.x;this.offset.y+=error.y;
        const size=Math.hypot(this.offset.x,this.offset.y);
        if(size>45){this.offset.x*=45/size;this.offset.y*=45/size;}
      }else this.offset=zero();
      this.base=rebuilt;this.dirty=false;
    }
    // Record the PREVIOUS input over the elapsed interval; the new key state
    // starts at this exact timestamp. Retain all partial segments even after
    // key release or a change of direction, so the preview never rewinds.
    if(available){
      let left=elapsed;
      while(left>0){
        const part=Math.min(STEP_MS-this.accumulator,left);
        this.append(this.input,part);left-=part;
        if(this.accumulator===STEP_MS)this.commit(send,canMove);
      }
    }else{
      this.partial=[];this.accumulator=0;
    }
    this.input=input;
    const preview=applySegments({...this.base},available&&this.pending.length<MAX_PENDING?this.partial:[],canMove,this.server.zone,this.relief);
    const previous=this.position;
    const decay=Math.exp(-elapsed/90);
    this.offset.x*=decay;this.offset.y*=decay;
    if(Math.hypot(this.offset.x,this.offset.y)<.12)this.offset=zero();
    const corrected={x:preview.x+this.offset.x,y:preview.y+this.offset.y};
    this.position=canMove(corrected.x,corrected.y)?corrected:preview;
    if(this.position===preview)this.offset=zero();
    if(active(input))this.facing=direction(x,y);
    else if(!this.pending.length&&!this.partial.some(active)&&!this.server.moving)this.facing={x:this.server.facingX,y:this.server.facingY};
    this.moving=available&&active(input)&&distance(previous,this.position)>.02;
    return this.position;
  }
}


// Presentation clock follows actual packet reception time rather than
// Phaser's smoothed frame delta. A slow render frame must not create seconds
// of extra interpolation delay.
export class SnapshotTimeline{
  constructor(delay=INTERPOLATION_DELAY){this.delay=delay;this.reset();}
  reset(){this.frames=[];this.renderTime=null;this.receivedAt=0;this.sampledAt=null;}
  push(snapshot,receivedAt){
    const last=this.frames.at(-1);
    if(last&&(snapshot.epoch!==last.epoch||snapshot.time<last.time))this.reset();
    if(this.frames.at(-1)?.time===snapshot.time)return;
    this.receivedAt=receivedAt;
    this.frames.push(snapshot);
    if(this.frames.length>12)this.frames.shift();
  }
  sample(now,dt){
    const first=this.frames[0],last=this.frames.at(-1);
    if(!first)return null;
    const desired=clamp(last.time+clamp(now-this.receivedAt,0,this.delay)-this.delay,first.time,last.time);
    const elapsed=this.sampledAt===null?dt:Math.max(0,now-this.sampledAt);
    this.sampledAt=now;
    if(this.renderTime===null)this.renderTime=desired;
    else if(desired-this.renderTime>180||elapsed>200)this.renderTime=clamp(Math.max(this.renderTime,desired),first.time,last.time);
    else if(last.time-first.time<this.delay)this.renderTime=clamp(Math.max(this.renderTime,desired),first.time,last.time);
    else{
      // Let the presentation clock advance continuously. Packet-arrival
      // jitter moves the target slightly, but must not stop a remote actor
      // for one frame and then accelerate it to catch up on the next.
      const expected=this.renderTime+elapsed;
      const rate=clamp(1+(desired-expected)/280,.82,1.18);
      this.renderTime=clamp(this.renderTime+elapsed*rate,first.time,last.time);
    }
    let a=first,b=first;
    for(const frame of this.frames){b=frame;if(frame.time>=this.renderTime)break;a=frame;}
    const amount=b.time===a.time?0:clamp((this.renderTime-a.time)/(b.time-a.time),0,1);
    return {a,b,amount,time:this.renderTime};
  }
}
export function interpolatedEntity(pair,latest,read){
  if(!pair)return latest;
  const a=read(pair.a),b=read(pair.b);
  if(!a||!b||a.zone!==b.zone||a.caveSector!==b.caveSector||(latest.caveSector!==undefined&&b.caveSector!==latest.caveSector)||(latest.zone!==undefined&&b.zone!==latest.zone)||
     a.connected!==b.connected||distance(a,b)>120)return latest;
  const t=pair.amount,discrete=t<.5?a:b;
  return {...latest,...discrete,x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};
}

// A newly spawned constant-velocity cave spore is not allowed to jump to
// the latest snapshot and then rewind when the interpolation pair catches up.
// This affects presentation only: the server still owns lifetime and hits.
export function interpolatedSpore(pair,spore,latestTime){
 if(!pair)return spore;
 const start=(spore.until??latestTime+1700)-1700;
 if(pair.time<start)return null;
 const a=pair.a?.cave?.spores?.find(p=>p.id===spore.id),b=pair.b?.cave?.spores?.find(p=>p.id===spore.id);
 if(a&&b)return {...spore,x:a.x+(b.x-a.x)*pair.amount,y:a.y+(b.y-a.y)*pair.amount};
 const elapsed=clamp(latestTime-pair.time,0,1700)/1000;
 return {...spore,x:spore.x-(spore.dx??0)*225*elapsed,y:spore.y-(spore.dy??0)*225*elapsed};
}
