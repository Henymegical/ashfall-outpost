// Phaser can replay one queued native keyboard event on multiple engine
// ticks when a frame is busy. A physical key press must trigger a discrete
// action exactly once, without imposing a timer/debounce on fast players.
export function createDiscreteKeyGate(type='keydown'){
 const handled=new WeakSet();
 return event=>{
  if(!event||typeof event!=='object'||event.repeat||event.type!==type||handled.has(event))return false;
  handled.add(event);return true;
 };
}
