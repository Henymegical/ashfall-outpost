// For an attached pod, the separating X plane determines which side
// is nearer. Draw the far pod before the housing and the near pod after.
export function relayPodOrder(yaw){
  return Math.sin(yaw*Math.PI/180)>0?[-1,1]:[1,-1];
}

// Embedded strips run along the actual chassis perimeter, not the terrain.
// Only faces looking toward the camera are drawn; interrupted corners mirror
// the trim of both the GPU model and the painted sprite.
export function relayBaseSegments(w,h,yaw){
  const a=yaw*Math.PI/180,c=Math.cos(a),s=Math.sin(a),segments=[];
  const add=(axis,sign)=>{
    const normal=axis==='x'?s*sign:c*sign;if(normal<=.035)return;
    for(const [lo,hi] of [[-.76,-.10],[.10,.76]]){
      const p=axis==='x'?[sign*w*.442,lo*h*.43]:[lo*w*.44,sign*h*.432];
      const q=axis==='x'?[sign*w*.442,hi*h*.43]:[hi*w*.44,sign*h*.432];
      segments.push({p,q});
    }
  };
  for(const sign of [-1,1]){add('x',sign);add('y',sign);}return segments;
}

// Snap the whole beacon once so its one-pixel frame is even on every side.
export function paintRelayBeacon(g,p,on){
  const x=Math.round(p.x/g.step)-2,y=Math.round(p.y/g.step)-2;
  g.fillStyle(0x191c25).span(x,y,5,5);
  g.fillStyle(on?0xe89e56:0x60404b).span(x+1,y+1,3,3);
  if(on)g.fillStyle(0xffe6ba).span(x+1,y+1,3);
}

// The colored LED and its world-space aura share the same simulation-art frame.
export const relayBeaconOn=p=>Boolean(p.powered)&&((p.frame??0)%14)<5;
export const relayBeaconIntensity=p=>relayBeaconOn(p)?1:.12;
