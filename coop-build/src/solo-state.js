import { CORE_HEALTH, createBag } from '../../shared/simulation/world.js';

export const gameState = { ...createBag(), coreHealth: CORE_HEALTH };
