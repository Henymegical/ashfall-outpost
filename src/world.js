import {createBag,CORE_HEALTH} from '../shared/simulation/world.js';
export * from '../shared/simulation/world.js';
export const gameState={...createBag(),coreHealth:CORE_HEALTH};
