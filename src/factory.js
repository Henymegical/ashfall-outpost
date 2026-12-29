export * from '../shared/simulation/factory.js';
import { take as takeStock } from '../shared/simulation/factory.js';
import { gameState } from './world.js';
export function take(p){return takeStock(p,gameState);}
