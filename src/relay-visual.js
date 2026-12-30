// For an attached pod, the separating X plane determines which side
// is nearer. Draw the far pod before the housing and the near pod after.
export function relayPodOrder(yaw){
  return Math.sin(yaw*Math.PI/180)>0?[-1,1]:[1,-1];
}
