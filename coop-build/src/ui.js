// Legacy entry and the live co-op scene share the same terminal renderer.
import {setupUI as setupSharedUI} from '../../src/ui.js';
import {gameState} from './solo-state.js';
export const setupUI=(scene,options={})=>setupSharedUI(scene,{bag:gameState,...options});
