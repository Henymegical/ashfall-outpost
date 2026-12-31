// Dev keeps its separate loopback game port. A hosted build serves both
// the game and WS matchmaking on a single HTTPS origin.
export function outpostEndpoint(configured,where=globalThis.location){
 if(configured==='same-origin')return where.origin;
 return configured||where.protocol+'//'+where.hostname+':2567';
}
